-- 교환 · 반품 DB 테스트 (0015_claims.sql)
-- Supabase SQL Editor 에서 실행. 한 트랜잭션 · rollback. 끝까지 가면 'ALL PASSED'.

begin;

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111113', 'claim-test@example.com');
insert into members (id, login_id, name, email) values
  ('11111111-1111-1111-1111-111111111113', 'claimtest', '반품테스트', 'claim-test@example.com');

-- 저지 40,000 · 키링 20,000 → 상품 80,000 (무료배송)
insert into products (id, slug, name, price, status) values
  ('22222222-0000-0000-0000-0000000000b1', 'claim-jersey', '반품 저지', 40000, 'on_sale'),
  ('22222222-0000-0000-0000-0000000000b2', 'claim-keyring', '반품 키링', 20000, 'on_sale');
insert into inventory_items (sku, product_id, option_id, name, quantity) values
  ('C-JERSEY', '22222222-0000-0000-0000-0000000000b1', null, '저지', 10),
  ('C-KEYRING', '22222222-0000-0000-0000-0000000000b2', null, '키링', 10);
insert into coupons (id, name, discount_type, discount_value, issue_type) values
  ('55555555-0000-0000-0000-0000000000c1', '8천원 쿠폰', 'fixed', 8000, 'targeted');
insert into member_coupons (id, coupon_id, member_id) values
  ('66666666-0000-0000-0000-0000000000c1', '55555555-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111113');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111113","role":"authenticated"}', true);

do $$
declare
  r record;
  q record;
  v_order uuid;
  v_order_no text;
  v_jersey uuid;
  v_claim uuid;
  v_failed boolean;
begin
  -- 저지 1 + 키링 2 = 80,000, 쿠폰 8,000 → 결제 72,000
  select * into r from create_order(
    '[{"product_id":"22222222-0000-0000-0000-0000000000b1","option_id":null,"quantity":1},
      {"product_id":"22222222-0000-0000-0000-0000000000b2","option_id":null,"quantity":2}]',
    '{"name":"홍길동","phone":"01012345678","postcode":"06100","address":"서울"}',
    '66666666-0000-0000-0000-0000000000c1', 0);
  assert r.total_amount = 72000, format('total %s', r.total_amount);
  v_order_no := r.order_no;
  select id into v_order from orders where order_no = v_order_no;
  select id into v_jersey from order_items where order_id = v_order and sku = 'C-JERSEY';

  -- 배송 전 신청 거부
  v_failed := false;
  begin
    perform request_claim(v_order_no, 'return', 'change_of_mind', null,
      jsonb_build_array(jsonb_build_object('order_item_id', v_jersey, 'quantity', 1)));
  exception when others then v_failed := sqlerrm = 'claim_not_shipped';
  end;
  assert v_failed, '배송 전 반품 거부';

  -- 결제(토스 기록 흉내) → 배송완료 (적립 1% = 720)
  insert into payments (order_id, payment_key, method, status, approved_amount, raw)
    values (v_order, 'pk_claim', '카드', 'DONE', 72000, '{}');
  perform transition_order(v_order, 'paid', 'toss', 't');
  perform transition_order(v_order, 'preparing', 'admin', 't');
  perform transition_order(v_order, 'shipped', 'admin', 't');
  perform transition_order(v_order, 'delivered', 'admin', 't');
  assert point_balance('11111111-1111-1111-1111-111111111113') = 720, '구매 적립 720';

  -- 수량 초과 거부
  v_failed := false;
  begin
    perform request_claim(v_order_no, 'return', 'change_of_mind', null,
      jsonb_build_array(jsonb_build_object('order_item_id', v_jersey, 'quantity', 2)));
  exception when others then v_failed := sqlerrm = 'claim_quantity_exceeded';
  end;
  assert v_failed, '수량 초과 거부';

  -- 저지 1 단순변심 반품
  v_claim := request_claim(v_order_no, 'return', 'change_of_mind', '사이즈',
    jsonb_build_array(jsonb_build_object('order_item_id', v_jersey, 'quantity', 1)));

  -- 진행 중 클레임이 있으면 추가 신청 거부
  v_failed := false;
  begin
    perform request_claim(v_order_no, 'exchange', 'defect', null,
      jsonb_build_array(jsonb_build_object('order_item_id', v_jersey, 'quantity', 1)));
  exception when others then v_failed := sqlerrm = 'claim_in_progress';
  end;
  assert v_failed, '진행 중 중복 신청 거부';

  -- 견적: 상품 40,000 − 쿠폰 안분 4,000(8,000×40/80) − 반품배송비 3,000
  --       − 최초배송비 3,000 (남은 40,000 < 70,000 → 무료배송 깨짐) = 30,000
  --       적립 회수 720×40/80 = 360
  select * into q from quote_claim_refund(v_claim);
  assert q.items_amount = 40000, format('items %s', q.items_amount);
  assert q.coupon_share = 4000, format('coupon %s', q.coupon_share);
  assert q.shipping_deduction = 6000, format('ship %s', q.shipping_deduction);
  assert q.cash_amount = 30000, format('cash %s', q.cash_amount);
  assert q.points_restore = 0, format('restore %s', q.points_restore);
  assert q.points_revoke = 360, format('revoke %s', q.points_revoke);

  -- 회수 확인 전 환불 확정 거부
  v_failed := false;
  begin
    perform complete_claim_refund(v_claim, 30000);
  exception when others then v_failed := sqlerrm = 'claim_not_refundable';
  end;
  assert v_failed, '회수 전 환불 거부';

  perform set_claim_status(v_claim, 'approved');
  perform set_claim_status(v_claim, 'collected');

  -- 토스 취소 금액이 견적과 다르면 거부
  v_failed := false;
  begin
    perform complete_claim_refund(v_claim, 29999);
  exception when others then v_failed := sqlerrm like 'claim_refund_mismatch%';
  end;
  assert v_failed, '금액 불일치 거부';

  -- 환불 시작: 결제수단 환불액 고정
  assert begin_claim_refund(v_claim) = 30000, '환불액 고정 30000';
  -- 토스 취소가 반영된 뒤(남은 결제액 감소) 재시도해도 같은 금액
  update payments set canceled_amount = 30000 where payment_key = 'pk_claim';
  assert begin_claim_refund(v_claim) = 30000, '재시도 시 같은 금액';
  select * into q from quote_claim_refund(v_claim);
  assert q.cash_amount = 30000, format('취소 반영 후 견적 유지 %s', q.cash_amount);
  perform complete_claim_refund(v_claim, 30000);
  assert (select status from claims where id = v_claim) = 'completed', '완료';
  assert (select quantity from inventory_items where sku = 'C-JERSEY') = 10, '재고 복원';
  assert point_balance('11111111-1111-1111-1111-111111111113') = 360, '적립 회수 후 360';

  -- 반품은 완료 단계로 직접 못 넘긴다 (환불 함수로만)
  v_failed := false;
  begin
    perform set_claim_status(v_claim, 'completed');
  exception when others then v_failed := sqlerrm like 'claim_transition_not_allowed%';
  end;
  assert v_failed, '반품 직접 완료 거부';
end $$;

do $$
begin
  assert not has_function_privilege('authenticated', 'complete_claim_refund(uuid, integer, uuid)', 'execute'), '회원은 환불 확정 불가';
  assert not has_function_privilege('authenticated', 'set_claim_status(uuid, text, text)', 'execute'), '회원은 상태 변경 불가';
end $$;

select 'ALL PASSED' as result;

rollback;
