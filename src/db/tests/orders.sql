-- 주문 코어 DB 테스트 (0011_orders.sql)
--
-- Supabase SQL Editor 에서 그대로 실행한다. 전부 한 트랜잭션 안에서 돌고 마지막에 rollback 하므로
-- 데이터가 남지 않는다. 실패하면 해당 assert 의 메시지로 예외가 난다. 끝까지 가면 'ALL PASSED' 가 나온다.
--
-- 검증 항목
--   1. 주문 생성: DB 가격으로 금액 계산 · 배송비 · 재고 차감 · 장바구니는 아직 유지
--   2. 재고 부족: 한 항목이라도 모자라면 전체 롤백 (재고·주문 모두 그대로)
--   3. 판매중 아닌 상품 · 다른 상품의 옵션 · 옵션 누락 거부
--   4. 상태 전이: 허용 전이만 통과 · 같은 상태 재전이는 no-op · 결제 시 장바구니 정리
--   5. 직접 UPDATE 거부 (status)
--   6. 취소·만료 시 재고 복원
--   7. 회원(authenticated)은 transition_order 실행 권한이 없다

begin;

-- 테스트 회원 (auth.users → members)
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'order-test@example.com');
insert into members (id, login_id, name, email) values
  ('11111111-1111-1111-1111-111111111111', 'ordertest', '주문테스트', 'order-test@example.com');

-- 상품: 옵션 상품(재고 S:2, M:0) + 단일 상품(재고 5) + 판매종료 상품
insert into products (id, slug, name, price, status) values
  ('22222222-0000-0000-0000-000000000001', 'test-jersey', '테스트 저지', 99000, 'on_sale'),
  ('22222222-0000-0000-0000-000000000002', 'test-keyring', '테스트 키링', 15000, 'on_sale'),
  ('22222222-0000-0000-0000-000000000003', 'test-ended', '판매종료 상품', 10000, 'sale_ended');
insert into product_options (id, product_id, label, price) values
  ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'S', 99000),
  ('33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', 'M', 99000);
insert into inventory_items (sku, product_id, option_id, name, quantity) values
  ('T-JERSEY-S', '22222222-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000001', '저지 S', 2),
  ('T-JERSEY-M', '22222222-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002', '저지 M', 0),
  ('T-KEYRING', '22222222-0000-0000-0000-000000000002', null, '키링', 5),
  ('T-ENDED', '22222222-0000-0000-0000-000000000003', null, '종료', 9);

-- 장바구니 (결제 후 정리되는지 본다)
insert into carts (id, member_id) values ('44444444-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111');
insert into cart_items (cart_id, product_id, option_id, quantity) values
  ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', null, 2);

-- 회원 세션 흉내 (auth.uid())
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

do $$
declare
  r record;
  v_order uuid;
  v_ok boolean;
  v_failed boolean;
begin
  -- 1. 키링 2개 = 30,000 + 배송비 3,000
  select * into r from create_order(
    '[{"product_id":"22222222-0000-0000-0000-000000000002","option_id":null,"quantity":2}]',
    '{"name":"홍길동","phone":"01012345678","postcode":"06100","address":"서울 강남구"}'
  );
  assert r.total_amount = 33000, format('1: 금액 %s', r.total_amount);
  assert r.order_name = '테스트 키링', format('1: 주문명 %s', r.order_name);
  assert (select quantity from inventory_items where sku = 'T-KEYRING') = 3, '1: 재고 차감';
  assert (select count(*) from cart_items where cart_id = '44444444-0000-0000-0000-000000000001') = 1, '1: 결제 전 장바구니 유지';
  select id into v_order from orders where order_no = r.order_no;
  assert (select status from orders where id = v_order) = 'pending_payment', '1: 초기 상태';

  -- 무료배송 경계: 저지 S 1개 = 99,000 → 배송비 0
  select * into r from create_order(
    '[{"product_id":"22222222-0000-0000-0000-000000000001","option_id":"33333333-0000-0000-0000-000000000001","quantity":1}]',
    '{"name":"홍길동","phone":"01012345678","postcode":"06100","address":"서울 강남구"}'
  );
  assert r.total_amount = 99000, format('1: 무료배송 금액 %s', r.total_amount);
  assert (select quantity from inventory_items where sku = 'T-JERSEY-S') = 1, '1: 옵션 재고 차감';

  -- 2. 재고 부족(저지 S 2개 요청, 남은 1개) + 키링 1개 → 전체 롤백
  v_failed := false;
  begin
    perform create_order(
      '[{"product_id":"22222222-0000-0000-0000-000000000002","option_id":null,"quantity":1},
        {"product_id":"22222222-0000-0000-0000-000000000001","option_id":"33333333-0000-0000-0000-000000000001","quantity":2}]',
      '{"name":"홍길동","phone":"01012345678","postcode":"06100","address":"서울 강남구"}'
    );
  exception when others then
    v_failed := sqlerrm = 'out_of_stock';
  end;
  assert v_failed, '2: out_of_stock 이어야 함';
  assert (select quantity from inventory_items where sku = 'T-KEYRING') = 3, '2: 앞 항목 차감도 롤백';
  assert (select count(*) from orders where member_id = '11111111-1111-1111-1111-111111111111') = 2, '2: 주문 미생성';

  -- 3. 거부 케이스
  v_failed := false;
  begin
    perform create_order('[{"product_id":"22222222-0000-0000-0000-000000000003","quantity":1}]',
      '{"name":"a","phone":"01012345678","postcode":"06100","address":"x"}');
  exception when others then v_failed := sqlerrm = 'product_unavailable';
  end;
  assert v_failed, '3: 판매종료 상품 거부';

  v_failed := false;
  begin
    perform create_order('[{"product_id":"22222222-0000-0000-0000-000000000001","quantity":1}]',
      '{"name":"a","phone":"01012345678","postcode":"06100","address":"x"}');
  exception when others then v_failed := sqlerrm = 'option_required';
  end;
  assert v_failed, '3: 옵션 누락 거부';

  v_failed := false;
  begin
    perform create_order('[{"product_id":"22222222-0000-0000-0000-000000000002","option_id":"33333333-0000-0000-0000-000000000001","quantity":1}]',
      '{"name":"a","phone":"01012345678","postcode":"06100","address":"x"}');
  exception when others then v_failed := sqlerrm = 'option_unavailable';
  end;
  assert v_failed, '3: 다른 상품 옵션 거부';

  -- 4. 전이
  v_ok := transition_order(v_order, 'paid', 'toss', 'test');
  assert v_ok, '4: pending → paid';
  assert (select paid_at is not null from orders where id = v_order), '4: paid_at';
  assert (select count(*) from cart_items where cart_id = '44444444-0000-0000-0000-000000000001') = 0, '4: 결제 후 장바구니 정리';
  v_ok := transition_order(v_order, 'paid', 'toss', 'dup');
  assert not v_ok, '4: 같은 상태 재전이는 no-op';

  v_failed := false;
  begin
    perform transition_order(v_order, 'delivered', 'admin', 'skip');
  exception when others then v_failed := sqlerrm like 'transition_not_allowed%';
  end;
  assert v_failed, '4: paid → delivered 건너뛰기 거부';

  -- 5. 직접 UPDATE 거부
  v_failed := false;
  begin
    update orders set status = 'delivered' where id = v_order;
  exception when others then v_failed := true;
  end;
  assert v_failed, '5: status 직접 UPDATE 거부';

  -- 6. 취소 → 재고 복원 (키링 3 → 5)
  v_ok := transition_order(v_order, 'canceled', 'member', 'test');
  assert (select quantity from inventory_items where sku = 'T-KEYRING') = 5, '6: 취소 시 재고 복원';
  assert (select count(*) from order_status_history where order_id = v_order) = 2, '6: 이력 2건';

  v_failed := false;
  begin
    perform transition_order(v_order, 'paid', 'toss', 'revive');
  exception when others then v_failed := sqlerrm like 'transition_not_allowed%';
  end;
  assert v_failed, '6: 취소된 주문은 되살릴 수 없음';
end $$;

-- 7. 권한: transition_order 는 service_role 만
do $$
begin
  assert not has_function_privilege('authenticated', 'transition_order(uuid, order_status, text, text, uuid)', 'execute'),
    '7: authenticated 는 transition_order 실행 불가';
  assert not has_function_privilege('anon', 'create_order(jsonb, jsonb, uuid, integer)', 'execute'), '7: anon 은 create_order 불가';
  assert has_function_privilege('authenticated', 'create_order(jsonb, jsonb, uuid, integer)', 'execute'), '7: authenticated 는 create_order 가능';
end $$;

select 'ALL PASSED' as result;

rollback;
