-- 적립금 · 쿠폰 DB 테스트 (0014_rewards.sql)
-- Supabase SQL Editor 에서 실행. 한 트랜잭션 · rollback. 끝까지 가면 'ALL PASSED'.

begin;

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111112', 'reward-test@example.com');
insert into members (id, login_id, name, email) values
  ('11111111-1111-1111-1111-111111111112', 'rewardtest', '적립테스트', 'reward-test@example.com');

insert into products (id, slug, name, price, status) values
  ('22222222-0000-0000-0000-0000000000a1', 'reward-cap', '테스트 모자', 40000, 'on_sale');
insert into inventory_items (sku, product_id, option_id, name, quantity) values
  ('T-CAP', '22222222-0000-0000-0000-0000000000a1', null, '모자', 10);

-- 적립금 5,000 (관리자 지급)
insert into point_ledger (member_id, kind, amount, reason)
  values ('11111111-1111-1111-1111-111111111112', 'admin', 5000, '테스트 지급');

-- 쿠폰: 10% (최대 3,000, 최소 30,000) · 정액 5,000 (만료됨)
insert into coupons (id, name, discount_type, discount_value, max_discount, min_order_amount, issue_type) values
  ('55555555-0000-0000-0000-000000000001', '10% 쿠폰', 'percent', 10, 3000, 30000, 'targeted');
insert into coupons (id, name, discount_type, discount_value, issue_type, valid_until) values
  ('55555555-0000-0000-0000-000000000002', '만료 쿠폰', 'fixed', 5000, 'targeted', now() - interval '1 day');
insert into coupons (id, name, discount_type, discount_value, issue_type, code) values
  ('55555555-0000-0000-0000-000000000003', '코드 쿠폰', 'fixed', 1000, 'code', 'GENG2026');
insert into member_coupons (id, coupon_id, member_id) values
  ('66666666-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111112'),
  ('66666666-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111112');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111112","role":"authenticated"}', true);

do $$
declare
  r record;
  v_order uuid;
  v_failed boolean;
  v_items constant jsonb := '[{"product_id":"22222222-0000-0000-0000-0000000000a1","option_id":null,"quantity":1}]';
  v_recipient constant jsonb := '{"name":"홍길동","phone":"01012345678","postcode":"06100","address":"서울"}';
begin
  -- 미리보기: 40,000 + 배송 3,000 − 쿠폰 3,000(10%=4,000 → 최대 3,000) − 적립금 2,000 = 38,000
  select * into r from preview_order_amount(v_items, '66666666-0000-0000-0000-000000000001', 2000);
  assert r.coupon_discount = 3000, format('preview coupon %s', r.coupon_discount);
  assert r.total_amount = 38000, format('preview total %s', r.total_amount);
  assert r.points_balance = 5000 and r.max_points = 5000, 'preview points';

  -- 만료 쿠폰은 미리보기에서 오류 코드로
  select * into r from preview_order_amount(v_items, '66666666-0000-0000-0000-000000000002', 0);
  assert r.coupon_error = 'coupon_expired' and r.coupon_discount = 0, format('preview expired %s', r.coupon_error);

  -- 적립금 초과 사용 거부 (잔액 5,000)
  v_failed := false;
  begin
    perform create_order(v_items, v_recipient, null, 6000);
  exception when others then v_failed := sqlerrm = 'points_exceed';
  end;
  assert v_failed, 'points_exceed 이어야 함';
  assert (select quantity from inventory_items where sku = 'T-CAP') = 10, '실패 시 재고 롤백';

  -- 주문: 쿠폰 + 적립금 2,000
  select * into r from create_order(v_items, v_recipient, '66666666-0000-0000-0000-000000000001', 2000);
  assert r.total_amount = 38000, format('order total %s', r.total_amount);
  select id into v_order from orders where order_no = r.order_no;
  assert point_balance('11111111-1111-1111-1111-111111111112') = 3000, '사용 후 잔액 3,000';
  assert (select used_order_id from member_coupons where id = '66666666-0000-0000-0000-000000000001') = v_order, '쿠폰 사용 표시';

  -- 같은 쿠폰 재사용 거부
  v_failed := false;
  begin
    perform create_order(v_items, v_recipient, '66666666-0000-0000-0000-000000000001', 0);
  exception when others then v_failed := sqlerrm = 'coupon_used';
  end;
  assert v_failed, 'coupon_used 이어야 함';

  -- 만료 → 적립금 · 쿠폰 복원, 재고 복원
  perform transition_order(v_order, 'expired', 'system', 'test');
  assert point_balance('11111111-1111-1111-1111-111111111112') = 5000, '만료 시 적립금 복원';
  assert (select used_order_id is null from member_coupons where id = '66666666-0000-0000-0000-000000000001'), '만료 시 쿠폰 복원';
  assert (select quantity from inventory_items where sku = 'T-CAP') = 10, '만료 시 재고 복원';

  -- 다시 주문 → 배송완료 → 구매 적립 1% (결제금액 43,000 → 430)
  select * into r from create_order(v_items, v_recipient, null, 0);
  select id into v_order from orders where order_no = r.order_no;
  perform transition_order(v_order, 'paid', 'toss', 't');
  perform transition_order(v_order, 'preparing', 'admin', 't');
  perform transition_order(v_order, 'shipped', 'admin', 't');
  perform transition_order(v_order, 'delivered', 'admin', 't');
  assert (select amount from point_ledger where order_id = v_order and kind = 'earn') = 430, '구매 적립 430';

  -- 원장은 수정 · 삭제 불가
  v_failed := false;
  begin
    update point_ledger set amount = 999999 where order_id = v_order;
  exception when others then v_failed := true;
  end;
  assert v_failed, '원장 UPDATE 거부';

  -- 관리자 차감은 잔액을 넘지 못한다
  v_failed := false;
  begin
    perform admin_adjust_points('11111111-1111-1111-1111-111111111112', -1000000, '테스트', null);
  exception when others then v_failed := sqlerrm = 'points_insufficient';
  end;
  assert v_failed, '관리자 초과 차감 거부';

  -- 코드 쿠폰 등록 · 중복 등록 거부
  perform redeem_coupon_code('geng2026');
  v_failed := false;
  begin
    perform redeem_coupon_code('GENG2026');
  exception when others then v_failed := sqlerrm = 'coupon_already_owned';
  end;
  assert v_failed, '코드 쿠폰 중복 등록 거부';
end $$;

do $$
begin
  assert not has_function_privilege('authenticated', 'create_order_base(jsonb, jsonb)', 'execute'), '내부 주문 함수 직접 호출 불가';
  assert not has_function_privilege('authenticated', 'point_balance(uuid)', 'execute'), '잔액 함수 직접 호출 불가';
end $$;

select 'ALL PASSED' as result;

rollback;
