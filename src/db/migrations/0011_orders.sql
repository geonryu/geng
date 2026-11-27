-- 0011_orders — 자사몰 주문 코어 · 결제 기록 (국내샵 독립 오픈)
--
-- 소유권: 내 DB 가 원본이다. 금액의 최종 원본은 PG(토스페이먼츠)다 (AGENTS.md §1).
-- 외부 채널 주문 미러(unified_orders)와는 별개 테이블이며, 서로 되쓰지 않는다.
--
-- 안전 규칙을 DB 가 강제한다:
--   · 주문 생성은 create_order() 만. 가격은 DB 에서 다시 읽고, 클라이언트 금액은 받지 않는다.
--   · 재고 차감은 같은 트랜잭션의 조건부 UPDATE (quantity >= qty). 하나라도 모자라면 전체 롤백.
--   · 상태 전이는 transition_order() 만. orders.status 직접 UPDATE 는 트리거가 거부한다.
--   · 결제 기록(payments)은 서버(service role)만 쓴다. 회원은 민감 컬럼을 뺀 view 로만 읽는다.

-- ── 배송비 정책 — src/features/checkout/pricing.ts 와 같은 값이어야 한다 ──────────
create function shipping_fee_for(items_amount integer) returns integer
  language sql immutable
as $$
  select case when items_amount >= 70000 then 0 else 3000 end;
$$;

-- ── SKU 매핑: 상품·옵션 하나에 SKU 하나 ─────────────────────────────────────
-- 옵션이 없는 상품은 option_id 가 null 인 SKU 하나를 가진다.
create unique index inventory_items_product_option_uniq
  on inventory_items (product_id, coalesce(option_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where product_id is not null;

-- ── 주문 ──────────────────────────────────────────────────────────────────
create type order_status as enum (
  'pending_payment',   -- 주문 생성·재고 선점, 결제 전
  'awaiting_deposit',  -- 가상계좌 발급, 입금 전
  'paid',              -- 결제 완료
  'preparing',         -- 출고 준비 (Pasto 전달)
  'shipped',           -- 출고
  'delivered',         -- 배송 완료
  'canceled',          -- 결제 후 취소 (PG 취소 완료)
  'expired'            -- 결제 전 만료·취소
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  -- 토스 orderId 로 그대로 쓴다: [A-Za-z0-9_-]{6,64}
  order_no text not null unique check (order_no ~ '^[A-Za-z0-9_-]{6,64}$'),
  member_id uuid not null references members (id) on delete restrict,
  status order_status not null default 'pending_payment',
  order_name text not null,
  items_amount integer not null check (items_amount >= 0),
  shipping_amount integer not null check (shipping_amount >= 0),
  total_amount integer not null check (total_amount > 0),
  currency text not null default 'KRW',

  recipient_name text not null,
  recipient_phone text not null,
  postcode text not null,
  address text not null,
  address_detail text,
  delivery_memo text,

  -- pending_payment: 결제 제한 시각 / awaiting_deposit: 입금 기한
  expires_at timestamptz,
  paid_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint orders_total_matches check (total_amount = items_amount + shipping_amount)
);

create index orders_member_idx on orders (member_id, created_at desc);
create index orders_expiring_idx on orders (expires_at)
  where status in ('pending_payment', 'awaiting_deposit');

create trigger orders_set_updated_at
  before update on orders
  for each row execute function set_updated_at();

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete cascade,
  product_id uuid references products (id) on delete set null,
  option_id uuid references product_options (id) on delete set null,
  sku text not null references inventory_items (sku) on delete restrict,
  -- 주문 시점 스냅샷
  product_name text not null,
  option_label text,
  thumbnail_src text,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 99),
  line_amount integer not null check (line_amount = unit_price * quantity)
);

create index order_items_order_idx on order_items (order_id);

create table order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders (id) on delete cascade,
  from_status order_status,
  to_status order_status not null,
  actor text not null check (actor in ('member', 'admin', 'system', 'toss')),
  actor_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

create index order_status_history_order_idx on order_status_history (order_id, created_at);

-- ── 결제 기록 (토스페이먼츠 응답의 사본) ───────────────────────────────────────
create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders (id) on delete restrict,
  provider text not null default 'toss' check (provider = 'toss'),
  payment_key text not null unique,
  method text,                       -- 카드 · 간편결제 · 가상계좌 (토스 원문)
  status text not null,              -- DONE · WAITING_FOR_DEPOSIT · CANCELED … (토스 원문)
  approved_amount integer not null check (approved_amount >= 0),
  canceled_amount integer not null default 0 check (canceled_amount >= 0),
  -- 가상계좌: { bankCode, accountNumber, customerName, dueDate }
  virtual_account jsonb,
  -- 가상계좌 입금 웹훅 검증용 secret. 회원에게 노출하지 않는다.
  va_secret text,
  raw jsonb not null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint payments_cancel_le_approved check (canceled_amount <= approved_amount)
);

create index payments_order_idx on payments (order_id);

create trigger payments_set_updated_at
  before update on payments
  for each row execute function set_updated_at();

-- 웹훅 수신 원문 — 처리는 결제 재조회 결과로만 한다
create table payment_webhook_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  payment_key text,
  order_no text,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text
);

create index payment_webhook_events_key_idx on payment_webhook_events (payment_key, received_at desc);

-- ── 상태 직접 변경 차단 ────────────────────────────────────────────────────
-- transition_order() 가 트랜잭션 로컬 플래그를 켠 경우에만 status 변경을 허용한다.
create function guard_order_status() returns trigger
  language plpgsql
as $$
begin
  if new.status is distinct from old.status
     and coalesce(current_setting('app.order_transition', true), '') <> 'on' then
    raise exception '주문 상태는 transition_order() 로만 바꿀 수 있습니다 (AGENTS.md §1).';
  end if;
  return new;
end;
$$;

create trigger orders_guard_status
  before update on orders
  for each row execute function guard_order_status();

-- ── 주문 생성 ──────────────────────────────────────────────────────────────
-- p_items: [{ "product_id": uuid, "option_id": uuid|null, "quantity": int }]
-- p_recipient: { name, phone, postcode, address, address_detail?, memo? }
create function create_order(p_items jsonb, p_recipient jsonb)
  returns table (order_no text, total_amount integer, order_name text)
  language plpgsql security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_order_id uuid := gen_random_uuid();
  v_order_no text;
  v_items_amount integer := 0;
  v_shipping integer;
  v_first_name text;
  v_count integer;
  v_item jsonb;
  v_qty integer;
  v_product products%rowtype;
  v_option product_options%rowtype;
  v_has_options boolean;
  v_sku text;
  v_unit integer;
begin
  if v_member is null or not exists (select 1 from members where id = v_member) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > 50 then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  if coalesce(trim(p_recipient ->> 'name'), '') = ''
     or coalesce(trim(p_recipient ->> 'phone'), '') = ''
     or coalesce(trim(p_recipient ->> 'postcode'), '') = ''
     or coalesce(trim(p_recipient ->> 'address'), '') = '' then
    raise exception 'invalid_recipient' using errcode = 'P0001';
  end if;

  v_order_no := 'GG' || to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  insert into orders (
    id, order_no, member_id, status, order_name, items_amount, shipping_amount, total_amount,
    recipient_name, recipient_phone, postcode, address, address_detail, delivery_memo, expires_at
  ) values (
    -- 금액은 아래 루프가 DB 가격으로 계산한 뒤 채운다 (자리값은 check 제약을 만족시키는 값)
    v_order_id, v_order_no, v_member, 'pending_payment', '-', 1, 0, 1,
    trim(p_recipient ->> 'name'), trim(p_recipient ->> 'phone'), trim(p_recipient ->> 'postcode'),
    trim(p_recipient ->> 'address'), nullif(trim(p_recipient ->> 'address_detail'), ''),
    nullif(trim(p_recipient ->> 'memo'), ''), now() + interval '30 minutes'
  );

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'invalid_quantity' using errcode = 'P0001';
    end if;

    select * into v_product from products
      where id = (v_item ->> 'product_id')::uuid and status = 'on_sale';
    if not found then
      raise exception 'product_unavailable' using errcode = 'P0001';
    end if;

    v_has_options := exists (select 1 from product_options where product_id = v_product.id);
    if v_item ->> 'option_id' is not null then
      select * into v_option from product_options
        where id = (v_item ->> 'option_id')::uuid and product_id = v_product.id;
      if not found then
        raise exception 'option_unavailable' using errcode = 'P0001';
      end if;
      v_unit := v_option.price;
    elsif v_has_options then
      raise exception 'option_required' using errcode = 'P0001';
    else
      v_option := null;
      v_unit := v_product.price;
    end if;

    select sku into v_sku from inventory_items
      where product_id = v_product.id
        and option_id is not distinct from v_option.id;
    if v_sku is null then
      raise exception 'sku_missing' using errcode = 'P0001';
    end if;

    -- 원자 차감: 남은 수량이 모자라면 0행 → 전체 롤백
    update inventory_items set quantity = quantity - v_qty
      where sku = v_sku and quantity >= v_qty;
    if not found then
      raise exception 'out_of_stock' using errcode = 'P0001';
    end if;

    insert into order_items (
      order_id, product_id, option_id, sku, product_name, option_label, thumbnail_src,
      unit_price, quantity, line_amount
    ) values (
      v_order_id, v_product.id, v_option.id, v_sku, v_product.name, v_option.label,
      v_product.thumbnail_src, v_unit, v_qty, v_unit * v_qty
    );

    v_items_amount := v_items_amount + v_unit * v_qty;
    if v_first_name is null then
      v_first_name := v_product.name;
    end if;
  end loop;

  v_shipping := shipping_fee_for(v_items_amount);

  update orders set
    items_amount = v_items_amount,
    shipping_amount = v_shipping,
    total_amount = v_items_amount + v_shipping,
    order_name = case when v_count > 1 then v_first_name || ' 외 ' || (v_count - 1) || '건' else v_first_name end
  where id = v_order_id;

  -- 장바구니는 여기서 비우지 않는다. 결제가 끝나야(transition_order → paid/awaiting_deposit) 비운다.

  return query select o.order_no, o.total_amount, o.order_name from orders o where o.id = v_order_id;
end;
$$;

-- ── 상태 전이 ──────────────────────────────────────────────────────────────
-- 허용 전이는 src/features/orders/state.ts 의 ORDER_TRANSITIONS 와 같아야 한다.
-- 이미 목표 상태면 아무것도 하지 않고 false 를 돌려준다 (웹훅 중복·새로고침 멱등).
create function transition_order(
  p_order_id uuid,
  p_to order_status,
  p_actor text,
  p_reason text default null,
  p_actor_id uuid default null
) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  v_from order_status;
  v_allowed boolean;
begin
  select status into v_from from orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  if v_from = p_to then
    return false;
  end if;

  v_allowed := case v_from
    when 'pending_payment'  then p_to in ('paid', 'awaiting_deposit', 'expired')
    when 'awaiting_deposit' then p_to in ('paid', 'expired')
    when 'paid'             then p_to in ('preparing', 'canceled')
    when 'preparing'        then p_to in ('shipped')
    when 'shipped'          then p_to in ('delivered')
    else false
  end;

  if not v_allowed then
    raise exception 'transition_not_allowed: % -> %', v_from, p_to using errcode = 'P0001';
  end if;

  perform set_config('app.order_transition', 'on', true);
  update orders set
    status = p_to,
    paid_at = case when p_to = 'paid' then now() else paid_at end,
    canceled_at = case when p_to in ('canceled', 'expired') then now() else canceled_at end
  where id = p_order_id;
  perform set_config('app.order_transition', 'off', true);

  -- 결제가 끝나면(가상계좌는 발급 시점) 주문한 항목을 장바구니에서 뺀다
  if p_to in ('paid', 'awaiting_deposit') then
    delete from cart_items ci
      using carts c, orders o
      where o.id = p_order_id and ci.cart_id = c.id and c.member_id = o.member_id
        and exists (
          select 1 from order_items oi
          where oi.order_id = p_order_id
            and oi.product_id = ci.product_id
            and oi.option_id is not distinct from ci.option_id
        );
  end if;

  -- 결제 전 만료 · 결제 후 취소는 선점한 재고를 돌려놓는다
  if p_to in ('canceled', 'expired') then
    update inventory_items i set quantity = i.quantity + s.qty
      from (select sku, sum(quantity) as qty from order_items where order_id = p_order_id group by sku) s
      where i.sku = s.sku;
  end if;

  insert into order_status_history (order_id, from_status, to_status, actor, actor_id, reason)
    values (p_order_id, v_from, p_to, p_actor, p_actor_id, p_reason);

  return true;
end;
$$;

-- security definer 함수는 기본적으로 PUBLIC 실행 권한이 있다 — 명시적으로 좁힌다.
revoke execute on function create_order(jsonb, jsonb) from public, anon;
grant execute on function create_order(jsonb, jsonb) to authenticated;

revoke execute on function transition_order(uuid, order_status, text, text, uuid) from public, anon, authenticated;
grant execute on function transition_order(uuid, order_status, text, text, uuid) to service_role;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_status_history enable row level security;
alter table payments enable row level security;
alter table payment_webhook_events enable row level security;

create policy orders_select_own on orders for select using (auth.uid() = member_id);
create policy orders_admin_read on orders for select using (is_admin());

create policy order_items_select_own on order_items for select using (
  exists (select 1 from orders o where o.id = order_id and o.member_id = auth.uid())
);
create policy order_items_admin_read on order_items for select using (is_admin());

create policy order_status_history_select_own on order_status_history for select using (
  exists (select 1 from orders o where o.id = order_id and o.member_id = auth.uid())
);
create policy order_status_history_admin_read on order_status_history for select using (is_admin());

-- payments 는 회원 정책을 두지 않는다 (va_secret · raw 보호). 회원은 아래 view 로 읽는다.
create policy payments_admin_read on payments for select using (is_admin());
create policy payment_webhook_events_admin_read on payment_webhook_events for select using (is_admin());

-- 회원용 결제 요약 — 소유자 권한으로 실행되므로 본인 필터를 view 안에 둔다.
create view member_payments_v as
  select p.order_id, p.method, p.status, p.approved_amount, p.canceled_amount,
         p.virtual_account, p.approved_at
  from payments p
  join orders o on o.id = p.order_id
  where o.member_id = auth.uid();

grant select on member_payments_v to authenticated;

-- ── 어드민 통합 주문 목록 — 자사몰 주문 + 외부 채널 미러 ──────────────────────
-- 쓰기 경로는 분리된다: 자사몰은 transition_order(), 미러는 동기화 잡.
create view admin_orders_v as
  select o.id, 'own'::sales_channel as channel, o.order_no as external_order_no,
         m.name as orderer_name, o.created_at as ordered_at, o.status::text as status,
         o.total_amount, o.currency, o.order_name as item_summary, 'own'::text as source
  from orders o
  join members m on m.id = o.member_id
  where is_admin()
  union all
  select u.id, u.channel, u.external_order_no, u.orderer_name, u.ordered_at, u.status,
         u.total_amount, u.currency,
         (select case when count(*) > 1 then min(i.product_name) || ' 외 ' || (count(*) - 1) || '건'
                      else min(i.product_name) end
            from unified_order_items i where i.order_id = u.id) as item_summary,
         'mirror'::text as source
  from unified_orders u
  where is_admin();

grant select on admin_orders_v to authenticated;
