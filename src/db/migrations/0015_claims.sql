-- 0015_claims — 교환 · 반품 (국내샵)
--
-- 흐름: 회원 신청(requested) → 관리자 승인(approved) / 거절(rejected) → 회수 확인(collected)
--       → 반품: 환불 실행 후 완료(completed) · 교환: 재발송 후 완료(completed)
--
-- 환불 금액은 quote_claim_refund() 한 곳에서만 계산한다. 실제 돈은 토스 부분취소로 움직이고,
-- 그게 성공한 뒤에만 complete_claim_refund() 가 원장 · 재고 · 상태를 확정한다 (AGENTS.md §1).

create table claims (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete restrict,
  member_id uuid not null references members (id) on delete restrict,
  claim_type text not null check (claim_type in ('return', 'exchange')),
  reason_type text not null check (reason_type in ('change_of_mind', 'defect', 'wrong_item')),
  reason_detail text,
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'collected', 'completed')),
  -- 반품 시 재고로 되돌릴지 (불량은 관리자가 끈다)
  restock boolean not null default true,
  -- 환불 확정값 (완료 시점 스냅샷)
  refund_items_amount integer,
  refund_coupon_share integer,
  refund_shipping_deduction integer,
  refund_cash_amount integer,
  refund_points_restore integer,
  refund_points_revoke integer,
  -- 환불 실행을 시작할 때 고정한 결제수단 환불액 — 토스 취소 후 장부 확정이 실패해도 같은 금액으로 재시도한다
  refund_cash_requested integer check (refund_cash_requested >= 0),
  -- 가상계좌 결제분 환불 계좌 — 환불 완료 시 지운다
  refund_bank text,
  refund_account_number text,
  refund_holder_name text,
  admin_note text,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  collected_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index claims_order_idx on claims (order_id);
create index claims_member_idx on claims (member_id, created_at desc);
create index claims_open_idx on claims (created_at) where status in ('requested', 'approved', 'collected');
create trigger claims_set_updated_at before update on claims for each row execute function set_updated_at();

create table claim_items (
  claim_id uuid not null references claims (id) on delete cascade,
  order_item_id uuid not null references order_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  primary key (claim_id, order_item_id)
);

alter table point_ledger add column claim_id uuid references claims (id) on delete set null;

-- 주문 상품별로 이미 반품(거절 제외)에 묶인 수량
create function claimed_quantity(p_order_item_id uuid, p_exclude_claim uuid default null) returns integer
  language sql stable security definer set search_path = public
as $$
  select coalesce(sum(ci.quantity), 0)::integer
    from claim_items ci join claims c on c.id = ci.claim_id
    where ci.order_item_id = p_order_item_id
      and c.status <> 'rejected'
      and c.claim_type = 'return'
      and (p_exclude_claim is null or c.id <> p_exclude_claim);
$$;

-- ── 신청 (회원) ────────────────────────────────────────────────────────────
-- p_items: [{ "order_item_id": uuid, "quantity": int }]
-- p_refund_account: { bank, account_number, holder_name } — 가상계좌로 결제한 주문의 반품일 때만
create function request_claim(
  p_order_no text,
  p_claim_type text,
  p_reason_type text,
  p_reason_detail text,
  p_items jsonb,
  p_refund_account jsonb default null
) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_order orders%rowtype;
  v_delivered_at timestamptz;
  v_method text;
  v_claim uuid;
  v_item jsonb;
  v_qty integer;
  v_ordered integer;
begin
  select * into v_order from orders where order_no = p_order_no;
  if not found or v_order.member_id is distinct from v_member then
    raise exception 'claim_order_not_found' using errcode = 'P0001';
  end if;
  if v_order.status not in ('shipped', 'delivered') then
    raise exception 'claim_not_shipped' using errcode = 'P0001';
  end if;
  if p_claim_type not in ('return', 'exchange') or p_reason_type not in ('change_of_mind', 'defect', 'wrong_item') then
    raise exception 'claim_invalid' using errcode = 'P0001';
  end if;

  -- 단순변심은 배송완료 후 7일 이내 (전자상거래법 청약철회 기간)
  if p_reason_type = 'change_of_mind' and v_order.status = 'delivered' then
    select max(created_at) into v_delivered_at from order_status_history
      where order_id = v_order.id and to_status = 'delivered';
    if v_delivered_at is not null and now() > v_delivered_at + interval '7 days' then
      raise exception 'claim_period_over' using errcode = 'P0001';
    end if;
  end if;

  if exists (select 1 from claims where order_id = v_order.id and status in ('requested', 'approved', 'collected')) then
    raise exception 'claim_in_progress' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'claim_items_required' using errcode = 'P0001';
  end if;

  select method into v_method from payments where order_id = v_order.id order by created_at desc limit 1;
  if p_claim_type = 'return' and v_method = '가상계좌'
     and (coalesce(p_refund_account ->> 'bank', '') = '' or coalesce(p_refund_account ->> 'account_number', '') = ''
          or coalesce(p_refund_account ->> 'holder_name', '') = '') then
    raise exception 'claim_refund_account_required' using errcode = 'P0001';
  end if;

  insert into claims (order_id, member_id, claim_type, reason_type, reason_detail,
                      refund_bank, refund_account_number, refund_holder_name)
    values (v_order.id, v_member, p_claim_type, p_reason_type, nullif(trim(p_reason_detail), ''),
            case when p_claim_type = 'return' and v_method = '가상계좌' then p_refund_account ->> 'bank' end,
            case when p_claim_type = 'return' and v_method = '가상계좌' then p_refund_account ->> 'account_number' end,
            case when p_claim_type = 'return' and v_method = '가상계좌' then p_refund_account ->> 'holder_name' end)
    returning id into v_claim;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    select quantity into v_ordered from order_items
      where id = (v_item ->> 'order_item_id')::uuid and order_id = v_order.id;
    if v_ordered is null or v_qty is null or v_qty < 1 then
      raise exception 'claim_items_invalid' using errcode = 'P0001';
    end if;
    if p_claim_type = 'return' and v_qty > v_ordered - claimed_quantity((v_item ->> 'order_item_id')::uuid) then
      raise exception 'claim_quantity_exceeded' using errcode = 'P0001';
    end if;
    if p_claim_type = 'exchange' and v_qty > v_ordered then
      raise exception 'claim_quantity_exceeded' using errcode = 'P0001';
    end if;
    insert into claim_items (claim_id, order_item_id, quantity)
      values (v_claim, (v_item ->> 'order_item_id')::uuid, v_qty);
  end loop;

  return v_claim;
end;
$$;

-- ── 환불액 계산 ─────────────────────────────────────────────────────────────
-- 반품 상품금액
--   − 쿠폰 할인 안분 (상품금액 비율)
--   − 단순변심 배송비 (반품배송비 + 무료배송이 깨지면 최초배송비)
-- = 환불 총액. 결제수단 환불(남은 결제액 한도)을 먼저, 나머지는 적립금으로 복원.
-- 이 주문으로 받은 구매 적립은 비율대로 회수하고, 잔액이 모자라면 부족분을 결제수단 환불에서 뺀다.
create function quote_claim_refund(p_claim_id uuid)
  returns table (
    items_amount integer,
    coupon_share integer,
    shipping_deduction integer,
    cash_amount integer,
    points_restore integer,
    points_revoke integer,
    revoke_shortage integer
  )
  language plpgsql stable security definer set search_path = public
as $$
declare
  v_claim claims%rowtype;
  v_order orders%rowtype;
  v_items integer;
  v_coupon integer;
  v_ship integer := 0;
  v_returned_before integer;
  v_remaining_items integer;
  v_gross integer;
  v_cash_left integer;
  v_points_left integer;
  v_cash integer;
  v_restore integer;
  v_earned integer;
  v_revoke integer;
  v_balance integer;
  v_shortage integer := 0;
  v_settings shop_settings%rowtype;
begin
  select * into v_claim from claims where id = p_claim_id;
  if not found or v_claim.claim_type <> 'return' then
    raise exception 'claim_not_return' using errcode = 'P0001';
  end if;
  select * into v_order from orders where id = v_claim.order_id;
  select * into v_settings from shop_settings;

  select coalesce(sum(oi.unit_price * ci.quantity), 0)::integer into v_items
    from claim_items ci join order_items oi on oi.id = ci.order_item_id
    where ci.claim_id = p_claim_id;

  v_coupon := case when v_order.items_amount > 0
                   then floor(v_order.coupon_discount::numeric * v_items / v_order.items_amount)::integer else 0 end;

  -- 이미 완료된 다른 반품의 상품금액
  select coalesce(sum(refund_items_amount), 0)::integer into v_returned_before
    from claims where order_id = v_order.id and status = 'completed' and claim_type = 'return' and id <> p_claim_id;

  if v_claim.reason_type = 'change_of_mind' then
    v_ship := v_settings.return_fee;
    v_remaining_items := v_order.items_amount - v_returned_before - v_items;
    -- 무료배송으로 받았는데 반품 후 남는 금액이 무료배송 기준 미만이면 최초 배송비를 받는다 (전체 반품 포함)
    if v_order.shipping_amount = 0 then
      v_ship := v_ship + shipping_fee_for(greatest(v_remaining_items, 0));
    end if;
  end if;

  v_gross := greatest(0, v_items - v_coupon - v_ship);

  -- 남은 결제액 · 남은 사용 적립금 (이전 반품에서 돌려준 만큼 뺀다)
  select coalesce(max(p.approved_amount - p.canceled_amount), 0)::integer into v_cash_left
    from payments p where p.order_id = v_order.id;
  select v_order.points_used - coalesce(sum(refund_points_restore), 0)::integer into v_points_left
    from claims where order_id = v_order.id and status = 'completed' and id <> p_claim_id;

  if v_claim.refund_cash_requested is not null then
    -- 환불 실행이 시작된 건: 결제수단 환불액은 고정값 (토스 취소가 이미 반영됐을 수 있어 남은 결제액으로 다시 계산하지 않는다)
    v_cash := v_claim.refund_cash_requested;
  else
    v_cash := least(v_gross, v_cash_left);
  end if;
  v_restore := least(greatest(v_gross - v_cash, 0), greatest(v_points_left, 0));

  -- 구매 적립 회수
  select coalesce(sum(amount), 0)::integer into v_earned from point_ledger
    where order_id = v_order.id and kind = 'earn';
  v_revoke := case when v_order.items_amount > 0
                   then floor(v_earned::numeric * v_items / v_order.items_amount)::integer else 0 end;
  if v_revoke > 0 then
    v_balance := point_balance(v_order.member_id) + v_restore;
    if v_balance < v_revoke then
      v_shortage := v_revoke - v_balance;
      v_revoke := v_balance;
      if v_claim.refund_cash_requested is null then
        v_cash := greatest(0, v_cash - v_shortage);
      end if;
    end if;
  end if;

  return query select v_items, v_coupon, v_ship, v_cash, v_restore, v_revoke, v_shortage;
end;
$$;

-- ── 상태 전환 (관리자 · service role) ─────────────────────────────────────────
create function set_claim_status(p_claim_id uuid, p_to text, p_note text default null) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  v_from text;
  v_type text;
begin
  select status, claim_type into v_from, v_type from claims where id = p_claim_id for update;
  if not found then
    raise exception 'claim_not_found' using errcode = 'P0001';
  end if;
  if not (
    (v_from = 'requested' and p_to in ('approved', 'rejected'))
    or (v_from = 'approved' and p_to in ('collected', 'rejected'))
    -- 반품 완료는 complete_claim_refund() 로만. 교환은 재발송 후 여기서 완료.
    or (v_from = 'collected' and p_to = 'completed' and v_type = 'exchange')
  ) then
    raise exception 'claim_transition_not_allowed: % -> %', v_from, p_to using errcode = 'P0001';
  end if;

  update claims set
    status = p_to,
    admin_note = coalesce(p_note, admin_note),
    approved_at = case when p_to = 'approved' then now() else approved_at end,
    collected_at = case when p_to = 'collected' then now() else collected_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    refund_bank = case when p_to in ('rejected', 'completed') then null else refund_bank end,
    refund_account_number = case when p_to in ('rejected', 'completed') then null else refund_account_number end,
    refund_holder_name = case when p_to in ('rejected', 'completed') then null else refund_holder_name end
  where id = p_claim_id;
end;
$$;

-- ── 반품 환불 시작: 결제수단 환불액 고정 (service role) ───────────────────────────
-- 처음 부를 때 견적의 결제수단 환불액을 claims.refund_cash_requested 에 고정하고, 이후에는 그 값을 돌려준다.
-- 토스 부분취소는 이 금액 + 같은 멱등키로만 요청한다 → 재시도해도 이중 환불되지 않는다.
create function begin_claim_refund(p_claim_id uuid) returns integer
  language plpgsql security definer set search_path = public
as $$
declare
  v_claim claims%rowtype;
  q record;
begin
  select * into v_claim from claims where id = p_claim_id for update;
  if not found or v_claim.claim_type <> 'return' or v_claim.status <> 'collected' then
    raise exception 'claim_not_refundable' using errcode = 'P0001';
  end if;
  if v_claim.refund_cash_requested is not null then
    return v_claim.refund_cash_requested;
  end if;
  select * into q from quote_claim_refund(p_claim_id);
  update claims set refund_cash_requested = q.cash_amount where id = p_claim_id;
  return q.cash_amount;
end;
$$;

-- ── 반품 환불 확정 (토스 부분취소 성공 후, service role) ─────────────────────────
-- p_cash_canceled 는 토스가 실제로 취소한 금액. 견적과 다르면 거부한다 (돈과 장부가 어긋나지 않게).
create function complete_claim_refund(p_claim_id uuid, p_cash_canceled integer, p_actor uuid default null)
  returns void
  language plpgsql security definer set search_path = public
as $$
declare
  v_claim claims%rowtype;
  v_order orders%rowtype;
  q record;
begin
  select * into v_claim from claims where id = p_claim_id for update;
  if not found or v_claim.claim_type <> 'return' or v_claim.status <> 'collected' then
    raise exception 'claim_not_refundable' using errcode = 'P0001';
  end if;
  select * into v_order from orders where id = v_claim.order_id;
  select * into q from quote_claim_refund(p_claim_id);

  if p_cash_canceled <> q.cash_amount then
    raise exception 'claim_refund_mismatch: quoted % canceled %', q.cash_amount, p_cash_canceled using errcode = 'P0001';
  end if;

  if q.points_restore > 0 then
    insert into point_ledger (member_id, order_id, claim_id, kind, amount, reason, created_by)
      values (v_order.member_id, v_order.id, p_claim_id, 'restore', q.points_restore, '반품 적립금 복원 ' || v_order.order_no, p_actor);
  end if;
  if q.points_revoke > 0 then
    insert into point_ledger (member_id, order_id, claim_id, kind, amount, reason, created_by)
      values (v_order.member_id, v_order.id, p_claim_id, 'revoke', -q.points_revoke, '반품 구매적립 회수 ' || v_order.order_no, p_actor);
  end if;

  if v_claim.restock then
    update inventory_items i set quantity = i.quantity + s.qty
      from (
        select oi.sku, sum(ci.quantity) as qty
          from claim_items ci join order_items oi on oi.id = ci.order_item_id
          where ci.claim_id = p_claim_id group by oi.sku
      ) s
      where i.sku = s.sku;
  end if;

  update claims set
    status = 'completed',
    completed_at = now(),
    refund_items_amount = q.items_amount,
    refund_coupon_share = q.coupon_share,
    refund_shipping_deduction = q.shipping_deduction,
    refund_cash_amount = q.cash_amount,
    refund_points_restore = q.points_restore,
    refund_points_revoke = q.points_revoke,
    refund_bank = null,
    refund_account_number = null,
    refund_holder_name = null
  where id = p_claim_id;
end;
$$;

revoke execute on function request_claim(text, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function request_claim(text, text, text, text, jsonb, jsonb) to authenticated;
revoke execute on function quote_claim_refund(uuid) from public, anon, authenticated;
grant execute on function quote_claim_refund(uuid) to service_role;
revoke execute on function set_claim_status(uuid, text, text) from public, anon, authenticated;
grant execute on function set_claim_status(uuid, text, text) to service_role;
revoke execute on function begin_claim_refund(uuid) from public, anon, authenticated;
grant execute on function begin_claim_refund(uuid) to service_role;
revoke execute on function complete_claim_refund(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function complete_claim_refund(uuid, integer, uuid) to service_role;
revoke execute on function claimed_quantity(uuid, uuid) from public, anon, authenticated;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table claims enable row level security;
alter table claim_items enable row level security;

-- 회원은 자기 클레임을 본다. 환불 계좌 컬럼은 화면에서 고르지 않는다.
create policy claims_select_own on claims for select using (auth.uid() = member_id);
create policy claims_admin_read on claims for select using (is_admin());
create policy claim_items_select_own on claim_items for select using (
  exists (select 1 from claims c where c.id = claim_id and c.member_id = auth.uid())
);
create policy claim_items_admin_read on claim_items for select using (is_admin());
