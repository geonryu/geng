-- 0008_schedules — 상품/배너 예약 (REQ003-03 · REQ002-04)
--
-- 예약은 "생성"이 아니라 상태 토글이다 (AGENTS.md §6). 대상은 미리 만들어 두고,
-- run_at 에 상품은 product_status 로, 배너는 is_active 로 바꾼다.
-- 같은 group_id 의 예약은 같은 시각에 함께 실행되는 묶음(상품 오픈 + 배너 오픈)이다.
--
-- 실행은 Inngest 가 5분마다 run_at <= now() 인 pending 을 집어 처리한다.
-- 외부 채널 반영 결과는 채널별로 schedule_runs 에 남긴다.
-- 미러 상품(source = 'mirror')은 채널이 원본이라 내 DB 를 고치지 않고 채널에만 보낸다.

create type schedule_target as enum ('product', 'banner');

create type schedule_status as enum (
  'pending',   -- 대기
  'running',   -- 실행 중
  'done',      -- 전부 성공
  'partial',   -- 일부 채널 실패
  'failed',    -- 실패
  'canceled'   -- 취소
);

create table schedules (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null default gen_random_uuid(),
  target_type schedule_target not null,
  product_id uuid references products (id) on delete cascade,
  banner_id uuid references banners (id) on delete cascade,
  -- 상품: 바꿀 상태 / 배너: 켤지(true) 끌지(false)
  product_status product_status,
  banner_active boolean,
  -- 반영할 외부 채널. 비어 있으면 내 DB 만 바꾼다.
  channels sales_channel[] not null default '{}',
  run_at timestamptz not null,
  status schedule_status not null default 'pending',
  memo text,
  created_by uuid references admin_users (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  executed_at timestamptz,

  -- REQ003-03 최소 5분 단위
  constraint schedules_run_at_5min check (
    extract(second from run_at) = 0 and extract(minute from run_at)::int % 5 = 0
  ),
  constraint schedules_target_product check (
    target_type <> 'product'
    or (product_id is not null and product_status is not null and banner_id is null)
  ),
  constraint schedules_target_banner check (
    target_type <> 'banner'
    or (banner_id is not null and banner_active is not null and product_id is null)
  )
);

create index schedules_due_idx on schedules (run_at) where status = 'pending';
create index schedules_group_idx on schedules (group_id);

create trigger schedules_set_updated_at
  before update on schedules
  for each row execute function set_updated_at();

create table schedule_runs (
  id bigint generated always as identity primary key,
  schedule_id uuid not null references schedules (id) on delete cascade,
  -- null = 내 DB 반영
  channel sales_channel,
  status text not null check (status in ('success', 'failed', 'skipped')),
  message text,
  attempted_at timestamptz not null default now()
);

create index schedule_runs_schedule_idx on schedule_runs (schedule_id);

alter table schedules enable row level security;
alter table schedule_runs enable row level security;

create policy schedules_admin_read on schedules for select using (is_admin());
create policy schedule_runs_admin_read on schedule_runs for select using (is_admin());
