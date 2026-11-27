-- 0014_rewards — 쇼핑몰 설정 · 적립금 원장 · 쿠폰 (국내샵)
--
-- 원칙 (AGENTS.md §1)
--   · 적립금은 원장(point_ledger) append-only. 잔액 = 합계. UPDATE · DELETE 는 트리거가 거부한다.
--   · 쿠폰 할인 · 적립금 사용은 create_order() 한 트랜잭션에서 재고 차감과 함께 확정된다.
--   · 복원(만료·취소)과 구매 적립(배송완료)은 주문 상태 변경 트리거가 한다 — 상태는 transition_order() 로만 바뀐다.
--   · 예치금은 범위 밖 (선불전자지급수단 검토 전).

-- ── 쇼핑몰 설정 (단일 행) ───────────────────────────────────────────────────
create table shop_settings (
  id boolean primary key default true check (id),
  -- 배송완료 시 결제금액(적립금 사용분 제외) 대비 적립률 %
  point_earn_rate numeric(5, 2) not null default 1.00 check (point_earn_rate between 0 and 50),
  -- PG 로 결제해야 하는 최소 금액 — 적립금으로 전액 결제하지 못하게 남겨 두는 값
  min_payment_amount integer not null default 100 check (min_payment_amount >= 100),
  -- 단순변심 반품 시 차감하는 반품배송비(편도) · 교환 왕복 배송비
  return_fee integer not null default 3000 check (return_fee >= 0),
  exchange_fee integer not null default 6000 check (exchange_fee >= 0),
  updated_at timestamptz not null default now()
);

insert into shop_settings (id) values (true);

create trigger shop_settings_set_updated_at before update on shop_settings
  for each row execute function set_updated_at();

-- ── 적립금 원장 ────────────────────────────────────────────────────────────
create table point_ledger (
  id bigint generated always as identity primary key,
  member_id uuid not null references members (id) on delete cascade,
  order_id uuid references orders (id) on delete set null,
  -- earn 구매적립(+) · use 주문사용(−) · restore 사용분 복원(+) · revoke 적립 회수(−) · admin 관리자 조정(±)
  kind text not null check (kind in ('earn', 'use', 'restore', 'revoke', 'admin')),
  amount integer not null check (amount <> 0),
  reason text not null,
  created_by uuid,
  created_at timestamptz not null default now(),

  constraint point_ledger_sign check (
    (kind in ('earn', 'restore') and amount > 0)
    or (kind in ('use', 'revoke') and amount < 0)
    or kind = 'admin'
  )
);

create index point_ledger_member_idx on point_ledger (member_id, created_at desc);
create index point_ledger_order_idx on point_ledger (order_id);

create function reject_ledger_mutation() returns trigger
  language plpgsql
as $$
begin
  raise exception '적립금 원장은 추가만 할 수 있습니다 (AGENTS.md §1).';
end;
$$;

create trigger point_ledger_append_only
  before update or delete on point_ledger
  for each row execute function reject_ledger_mutation();

create function point_balance(p_member uuid) returns integer
  language sql stable security definer set search_path = public
as $$
  select coalesce(sum(amount), 0)::integer from point_ledger where member_id = p_member;
$$;

-- ── 쿠폰 ──────────────────────────────────────────────────────────────────
create table coupons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  discount_type text not null check (discount_type in ('fixed', 'percent')),
  -- fixed: 원 · percent: 1~100
  discount_value integer not null check (discount_value > 0),
  max_discount integer check (max_discount > 0),
  min_order_amount integer not null default 0 check (min_order_amount >= 0),
  valid_from timestamptz,
  valid_until timestamptz,
  -- all: 관리자가 전체 회원에게 일괄 발급 · code: 회원이 코드 등록 · targeted: 지정 회원 발급
  issue_type text not null check (issue_type in ('all', 'code', 'targeted')),
  code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint coupons_percent_range check (discount_type <> 'percent' or discount_value <= 100),
  constraint coupons_code_required check ((issue_type = 'code') = (code is not null)),
  constraint coupons_period check (valid_until is null or valid_from is null or valid_until > valid_from)
);

create trigger coupons_set_updated_at before update on coupons
  for each row execute function set_updated_at();

create table member_coupons (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references coupons (id) on delete cascade,
  member_id uuid not null references members (id) on delete cascade,
  issued_at timestamptz not null default now(),
  used_order_id uuid references orders (id) on delete set null,
  used_at timestamptz,
  unique (coupon_id, member_id),
  constraint member_coupons_used_pair check ((used_order_id is null) = (used_at is null))
);

create index member_coupons_member_idx on member_coupons (member_id, issued_at desc);

-- ── 주문 금액 확장 ────────────────────────────────────────────────────────────
alter table orders add column coupon_discount integer not null default 0 check (coupon_discount >= 0);
alter table orders add column points_used integer not null default 0 check (points_used >= 0);
alter table orders add column member_coupon_id uuid references member_coupons (id) on delete set null;

alter table orders drop constraint orders_total_matches;
alter table orders add constraint orders_total_matches
  check (total_amount = items_amount + shipping_amount - coupon_discount - points_used);

-- ── 금액 계산 헬퍼 ───────────────────────────────────────────────────────────
-- 회원 쿠폰 1장의 할인액. 쓸 수 없으면 raise (코드 = 화면 문구 키).
create function coupon_discount_for(p_member_coupon_id uuid, p_member uuid, p_items_amount integer)
  returns integer
  language plpgsql stable security definer set search_path = public
as $$
declare
  v record;
  v_discount integer;
begin
  select c.*, mc.member_id, mc.used_order_id
    into v
    from member_coupons mc join coupons c on c.id = mc.coupon_id
    where mc.id = p_member_coupon_id;

  if not found or v.member_id is distinct from p_member then
    raise exception 'coupon_invalid' using errcode = 'P0001';
  end if;
  if v.used_order_id is not null then
    raise exception 'coupon_used' using errcode = 'P0001';
  end if;
  if not v.is_active
     or (v.valid_from is not null and now() < v.valid_from)
     or (v.valid_until is not null and now() >= v.valid_until) then
    raise exception 'coupon_expired' using errcode = 'P0001';
  end if;
  if p_items_amount < v.min_order_amount then
    raise exception 'coupon_min_order' using errcode = 'P0001';
  end if;

  if v.discount_type = 'fixed' then
    v_discount := v.discount_value;
  else
    v_discount := floor(p_items_amount * v.discount_value / 100.0)::integer;
    if v.max_discount is not null then
      v_discount := least(v_discount, v.max_discount);
    end if;
  end if;

  return greatest(0, least(v_discount, p_items_amount));
end;
$$;

-- 장바구니 항목의 상품금액 (create_order 와 같은 가격 규칙 — 옵션가가 있으면 옵션가)
create function price_items(p_items jsonb) returns integer
  language plpgsql stable security definer set search_path = public
as $$
declare
  v_item jsonb;
  v_total integer := 0;
  v_unit integer;
begin
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item ->> 'option_id' is not null then
      select o.price into v_unit
        from product_options o join products p on p.id = o.product_id
        where o.id = (v_item ->> 'option_id')::uuid
          and p.id = (v_item ->> 'product_id')::uuid and p.status = 'on_sale';
    else
      select price into v_unit from products
        where id = (v_item ->> 'product_id')::uuid and status = 'on_sale';
    end if;
    if v_unit is null then
      raise exception 'product_unavailable' using errcode = 'P0001';
    end if;
    v_total := v_total + v_unit * greatest(1, (v_item ->> 'quantity')::integer);
    v_unit := null;
  end loop;
  return v_total;
end;
$$;

-- ── 주문 생성 (쿠폰 · 적립금) ────────────────────────────────────────────────
-- 0011 의 주문 생성(가격 재계산 · 재고 차감)을 내부 함수로 두고, 그 위에 할인을 얹는다.
-- 둘은 같은 트랜잭션이라 할인 검증이 실패하면 재고 차감도 함께 롤백된다.
alter function create_order(jsonb, jsonb) rename to create_order_base;
revoke execute on function create_order_base(jsonb, jsonb) from public, anon, authenticated;

create function create_order(
  p_items jsonb,
  p_recipient jsonb,
  p_member_coupon_id uuid default null,
  p_points integer default 0
) returns table (order_no text, total_amount integer, order_name text)
  language plpgsql security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_base record;
  v_order orders%rowtype;
  v_coupon integer := 0;
  v_points integer := greatest(0, coalesce(p_points, 0));
  v_min integer;
  v_cap integer;
begin
  select * into v_base from create_order_base(p_items, p_recipient);
  select * into v_order from orders o where o.order_no = v_base.order_no;

  if p_member_coupon_id is null and v_points = 0 then
    return query select v_order.order_no, v_order.total_amount, v_order.order_name;
    return;
  end if;

  -- 같은 회원의 동시 주문이 같은 적립금 · 쿠폰을 두 번 쓰지 못하게 회원 행을 잠근다.
  perform 1 from members where id = v_member for update;

  if p_member_coupon_id is not null then
    v_coupon := coupon_discount_for(p_member_coupon_id, v_member, v_order.items_amount);
    update member_coupons set used_order_id = v_order.id, used_at = now()
      where id = p_member_coupon_id and used_order_id is null;
    if not found then
      raise exception 'coupon_used' using errcode = 'P0001';
    end if;
  end if;

  if v_points > 0 then
    select min_payment_amount into v_min from shop_settings;
    v_cap := least(point_balance(v_member), v_order.items_amount + v_order.shipping_amount - v_coupon - v_min);
    if v_points > v_cap then
      raise exception 'points_exceed' using errcode = 'P0001';
    end if;
    insert into point_ledger (member_id, order_id, kind, amount, reason)
      values (v_member, v_order.id, 'use', -v_points, '주문 사용 ' || v_order.order_no);
  end if;

  update orders o set
    coupon_discount = v_coupon,
    points_used = v_points,
    member_coupon_id = p_member_coupon_id,
    total_amount = o.items_amount + o.shipping_amount - v_coupon - v_points
  where o.id = v_order.id;

  return query select o.order_no, o.total_amount, o.order_name from orders o where o.id = v_order.id;
end;
$$;

revoke execute on function create_order(jsonb, jsonb, uuid, integer) from public, anon;
grant execute on function create_order(jsonb, jsonb, uuid, integer) to authenticated;

-- 주문서 금액 미리보기 — create_order 와 같은 계산을 읽기 전용으로. 재고 · 쿠폰 · 적립금을 건드리지 않는다.
create function preview_order_amount(p_items jsonb, p_member_coupon_id uuid default null, p_points integer default 0)
  returns table (
    items_amount integer,
    shipping_amount integer,
    coupon_discount integer,
    points_used integer,
    total_amount integer,
    points_balance integer,
    max_points integer,
    coupon_error text
  )
  language plpgsql stable security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_items integer;
  v_shipping integer;
  v_coupon integer := 0;
  v_coupon_error text;
  v_balance integer;
  v_min integer;
  v_max integer;
  v_points integer;
begin
  if v_member is null then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  v_items := price_items(p_items);
  v_shipping := shipping_fee_for(v_items);

  if p_member_coupon_id is not null then
    begin
      v_coupon := coupon_discount_for(p_member_coupon_id, v_member, v_items);
    exception when others then
      v_coupon := 0;
      v_coupon_error := sqlerrm;
    end;
  end if;

  select min_payment_amount into v_min from shop_settings;
  v_balance := point_balance(v_member);
  v_max := greatest(0, least(v_balance, v_items + v_shipping - v_coupon - v_min));
  v_points := least(greatest(0, coalesce(p_points, 0)), v_max);

  return query select v_items, v_shipping, v_coupon, v_points,
    v_items + v_shipping - v_coupon - v_points, v_balance, v_max, v_coupon_error;
end;
$$;

revoke execute on function preview_order_amount(jsonb, uuid, integer) from public, anon;
grant execute on function preview_order_amount(jsonb, uuid, integer) to authenticated;

-- ── 상태 변경 후속 처리: 복원 · 구매 적립 ───────────────────────────────────────
-- orders.status 는 transition_order() 로만 바뀌므로(guard_order_status) 이 트리거는 그 안에서만 돈다.
create function on_order_status_changed() returns trigger
  language plpgsql security definer set search_path = public
as $$
declare
  v_rate numeric;
  v_earn integer;
begin
  if new.status = old.status then
    return new;
  end if;

  -- 결제 전 만료 · 결제 후 취소: 사용한 적립금 복원, 유효기간 안의 쿠폰은 다시 쓸 수 있게
  if new.status in ('expired', 'canceled') then
    if new.points_used > 0 then
      insert into point_ledger (member_id, order_id, kind, amount, reason)
        values (new.member_id, new.id, 'restore', new.points_used, '주문 취소 복원 ' || new.order_no);
    end if;
    if new.member_coupon_id is not null then
      update member_coupons mc set used_order_id = null, used_at = null
        from coupons c
        where mc.id = new.member_coupon_id and c.id = mc.coupon_id
          and mc.used_order_id = new.id
          and (c.valid_until is null or c.valid_until > now());
    end if;
  end if;

  -- 배송완료: 실제 결제금액(적립금 사용분 제외) 기준 구매 적립
  if new.status = 'delivered' then
    select point_earn_rate into v_rate from shop_settings;
    v_earn := floor(new.total_amount * v_rate / 100)::integer;
    if v_earn > 0 and not exists (select 1 from point_ledger where order_id = new.id and kind = 'earn') then
      insert into point_ledger (member_id, order_id, kind, amount, reason)
        values (new.member_id, new.id, 'earn', v_earn, '구매 적립 ' || new.order_no);
    end if;
  end if;

  return new;
end;
$$;

create trigger orders_status_changed
  after update of status on orders
  for each row execute function on_order_status_changed();

-- ── 코드 쿠폰 등록 (회원) ─────────────────────────────────────────────────────
create function redeem_coupon_code(p_code text) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_coupon coupons%rowtype;
  v_id uuid;
begin
  if v_member is null or not exists (select 1 from members where id = v_member) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  select * into v_coupon from coupons
    where issue_type = 'code' and upper(code) = upper(trim(p_code)) and is_active;
  if not found or (v_coupon.valid_until is not null and now() >= v_coupon.valid_until) then
    raise exception 'coupon_code_invalid' using errcode = 'P0001';
  end if;
  insert into member_coupons (coupon_id, member_id) values (v_coupon.id, v_member)
    on conflict (coupon_id, member_id) do nothing
    returning id into v_id;
  if v_id is null then
    raise exception 'coupon_already_owned' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

revoke execute on function redeem_coupon_code(text) from public, anon;
grant execute on function redeem_coupon_code(text) to authenticated;

-- ── 관리자 적립금 조정 (service role) ─────────────────────────────────────────
-- create_order 와 같은 회원 행 잠금으로, 동시 주문의 적립금 사용과 경합해 잔액이 음수가 되지 않게 한다.
create function admin_adjust_points(p_member uuid, p_amount integer, p_reason text, p_actor uuid)
  returns integer
  language plpgsql security definer set search_path = public
as $$
declare
  v_balance integer;
begin
  if p_amount = 0 or coalesce(trim(p_reason), '') = '' then
    raise exception 'points_adjust_invalid' using errcode = 'P0001';
  end if;
  perform 1 from members where id = p_member for update;
  if not found then
    raise exception 'member_not_found' using errcode = 'P0001';
  end if;
  v_balance := point_balance(p_member);
  if v_balance + p_amount < 0 then
    raise exception 'points_insufficient' using errcode = 'P0001';
  end if;
  insert into point_ledger (member_id, kind, amount, reason, created_by)
    values (p_member, 'admin', p_amount, trim(p_reason), p_actor);
  return v_balance + p_amount;
end;
$$;

revoke execute on function admin_adjust_points(uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function admin_adjust_points(uuid, integer, text, uuid) to service_role;

-- 헬퍼 함수는 내부용 — 직접 호출 권한을 닫는다.
revoke execute on function coupon_discount_for(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function price_items(jsonb) from public, anon, authenticated;
revoke execute on function point_balance(uuid) from public, anon, authenticated;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table shop_settings enable row level security;
alter table point_ledger enable row level security;
alter table coupons enable row level security;
alter table member_coupons enable row level security;

create policy shop_settings_public_read on shop_settings for select using (true);
create policy point_ledger_select_own on point_ledger for select using (auth.uid() = member_id);
create policy point_ledger_admin_read on point_ledger for select using (is_admin());
-- 쿠폰 정의는 회원이 보유한 것만 보인다 (코드 쿠폰을 훑어보지 못하게)
create policy coupons_select_owned on coupons for select using (
  exists (select 1 from member_coupons mc where mc.coupon_id = coupons.id and mc.member_id = auth.uid())
);
create policy coupons_admin_read on coupons for select using (is_admin());
create policy member_coupons_select_own on member_coupons for select using (auth.uid() = member_id);
create policy member_coupons_admin_read on member_coupons for select using (is_admin());
