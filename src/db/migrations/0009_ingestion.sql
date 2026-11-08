-- 0009_ingestion — CSV 업로드 작업 (REQ001-01 · REQ001-05 · REQ003-02)
--
-- 업로드 → 미리보기 → 확인 → 커밋 (AGENTS.md §6). 서버가 파일을 다시 검증한 뒤
-- 행을 ingestion_job_rows 에 쌓고, 커밋은 Inngest 잡이 행을 읽어 업서트한다.
-- 주문의 멱등키는 (channel, external_order_no) — unified_orders 의 unique 와 같다.
-- 같은 파일을 다시 올리면 새 작업이 생기지만 주문은 갱신될 뿐 늘지 않는다.

create type ingestion_kind as enum ('orders', 'inventory');

create type ingestion_status as enum (
  'queued',      -- 커밋 요청됨, 잡 대기
  'committing',  -- 잡 실행 중
  'committed',   -- 완료
  'failed'       -- 실패 (error 참고)
);

create table ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  kind ingestion_kind not null,
  channel sales_channel,
  file_name text not null,
  status ingestion_status not null default 'queued',
  row_count integer not null default 0,
  -- 주문: 주문 수 / 재고: SKU 수
  record_count integer not null default 0,
  inserted_count integer,
  updated_count integer,
  error text,
  created_by uuid references admin_users (user_id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,

  constraint ingestion_jobs_orders_need_channel check (kind <> 'orders' or channel is not null)
);

create index ingestion_jobs_created_idx on ingestion_jobs (kind, created_at desc);

create table ingestion_job_rows (
  job_id uuid not null references ingestion_jobs (id) on delete cascade,
  line integer not null,
  payload jsonb not null,
  primary key (job_id, line)
);

alter table ingestion_jobs enable row level security;
alter table ingestion_job_rows enable row level security;

create policy ingestion_jobs_admin_read on ingestion_jobs for select using (is_admin());
