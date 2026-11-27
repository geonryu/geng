-- 0017_inventory_delta — 재고 업로드를 "덮어쓰기" 대신 "변화량 반영"으로
--
-- 문제: 업로드 미리보기(before) 와 커밋 사이에 주문이 재고를 차감(create_order)하면,
--       업로드 값으로 덮어쓸 때 그 차감이 사라져 초과 판매가 날 수 있다.
-- 해결: 커밋 시 quantity = quantity + (업로드값 − 미리보기 시점 값) 을 원자적으로 반영한다.
--       미리보기 이후의 주문 차감 · 취소 복원은 그대로 보존된다. 새 SKU 는 업로드값으로 만든다.
--
-- p_rows: [{ "sku": text, "name": text, "quantity": int, "before": int|null }]

create function apply_inventory_upload(p_rows jsonb, p_actor uuid default null) returns integer
  language plpgsql security definer set search_path = public
as $$
declare
  v_row jsonb;
  v_count integer := 0;
  v_before integer;
  v_after integer;
begin
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_after := (v_row ->> 'quantity')::integer;
    v_before := (v_row ->> 'before')::integer;
    if v_after is null or v_after < 0 then
      raise exception 'invalid_quantity: %', v_row ->> 'sku' using errcode = 'P0001';
    end if;

    if v_before is null then
      insert into inventory_items (sku, name, quantity, updated_by)
        values (v_row ->> 'sku', v_row ->> 'name', v_after, p_actor)
        on conflict (sku) do update
          set name = excluded.name, quantity = excluded.quantity, updated_by = excluded.updated_by;
    else
      update inventory_items set
        quantity = greatest(0, quantity + (v_after - v_before)),
        name = coalesce(nullif(v_row ->> 'name', ''), name),
        updated_by = p_actor
      where sku = v_row ->> 'sku';
      if not found then
        insert into inventory_items (sku, name, quantity, updated_by)
          values (v_row ->> 'sku', v_row ->> 'name', v_after, p_actor);
      end if;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function apply_inventory_upload(jsonb, uuid) from public, anon, authenticated;
grant execute on function apply_inventory_upload(jsonb, uuid) to service_role;
