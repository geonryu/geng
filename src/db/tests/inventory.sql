-- 재고 업로드 변화량 반영 테스트 (0017_inventory_delta.sql). rollback 되며 'ALL PASSED' 가 나오면 통과.
begin;

insert into inventory_items (sku, name, quantity) values ('D-TEST', '델타 테스트', 10);

do $$
begin
  -- 업로드 요청 시점 10 → 업로드값 15. 그 사이 주문으로 2개 차감되어 현재 8.
  update inventory_items set quantity = 8 where sku = 'D-TEST';
  perform apply_inventory_upload('[{"sku":"D-TEST","name":"델타 테스트","quantity":15,"before":10}]');
  assert (select quantity from inventory_items where sku = 'D-TEST') = 13, '변화량(+5)만 반영되어 13';

  -- 새 SKU 는 업로드값 그대로
  perform apply_inventory_upload('[{"sku":"D-NEW","name":"신규","quantity":7,"before":null}]');
  assert (select quantity from inventory_items where sku = 'D-NEW') = 7, '신규 SKU 7';

  -- 음수로 내려가지 않는다
  perform apply_inventory_upload('[{"sku":"D-TEST","name":"델타 테스트","quantity":0,"before":20}]');
  assert (select quantity from inventory_items where sku = 'D-TEST') = 0, '하한 0';
end $$;

select 'ALL PASSED' as result;
rollback;
