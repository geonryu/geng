-- 0007_admin — 관리자 계정 · 역할 · 감사 로그 (REQ004-04 · REQ002-05)
--
-- 소유권: 내 DB. 관리자는 Supabase Auth 사용자 중 admin_users 에 행이 있는 사람이다.
-- 회원(members)과 별개다 — 같은 auth 사용자가 둘 다일 수는 있다.
--
-- 쓰기는 서버 액션이 requireAdmin() 으로 권한을 확인한 뒤 service role 로 한다.
-- 그래서 아래 테이블에는 쓰기 정책을 두지 않는다 (RLS 가 anon/authenticated 쓰기를 막는다).
--
-- 첫 최고관리자는 SQL Editor 에서 직접 넣는다:
--   insert into admin_users (user_id, email, name, role)
--   select id, email, '이름', 'owner' from auth.users where email = '관리자@geng.gg';

create type admin_role as enum (
  'owner',     -- 최고관리자: 전체 + 관리자 계정
  'operator',  -- 운영: 주문 · 출고 · 상품 · 예약 · 재고 · 채널
  'content',   -- 콘텐츠: 상품 · 예약 · 콘텐츠
  'cs'         -- CS: 주문 조회 · 클레임 · 문의
);

create table admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null,
  role admin_role not null default 'operator',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger admin_users_set_updated_at
  before update on admin_users
  for each row execute function set_updated_at();

-- RLS 정책 안에서 admin_users 를 다시 읽으면 재귀가 되므로 security definer 로 감싼다.
create function is_admin() returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from admin_users where user_id = auth.uid() and is_active
  );
$$;

create table admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references admin_users (user_id) on delete set null,
  actor_email text not null,
  action text not null,          -- 'schedule.create', 'inventory.commit' …
  target_type text not null,     -- 'schedule', 'ingestion_job', 'admin_user' …
  target_id text,
  changes jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index admin_audit_logs_created_idx on admin_audit_logs (created_at desc);
create index admin_audit_logs_target_idx on admin_audit_logs (target_type, target_id);

alter table admin_users enable row level security;
alter table admin_audit_logs enable row level security;

create policy admin_users_admin_read on admin_users for select using (is_admin());
create policy admin_audit_logs_admin_read on admin_audit_logs for select using (is_admin());

-- 관리자는 채널 주문 read-model 과 발행 전 드래프트까지 전부 읽는다.
-- (쓰기는 여전히 0004 트리거가 service role 외에는 막는다.)
create policy unified_orders_admin_read on unified_orders for select using (is_admin());
create policy unified_order_items_admin_read on unified_order_items for select using (is_admin());
create policy products_admin_read on products for select using (is_admin());
create policy product_options_admin_read on product_options for select using (is_admin());
create policy banners_admin_read on banners for select using (is_admin());
