-- 0010_inventory — 마스터 재고 · 채널 SKU 매핑 · 동기화 이력 (REQ003-02 · REQ005-02 · REQ005-03)
--
-- 방향은 push 뿐이다: 마스터 재고(내 DB) → 채널. 채널 재고를 읽어 와 덮어쓰지 않는다.
-- 주문 시점의 실시간 차감은 각 채널이 소유한다 (AGENTS.md §1 재고 동시성 — 여기서 다루지 않음).
--
-- API 채널은 Inngest 가 초당 1건으로 push 하고, CSV 채널은 내보내기 파일로 넘긴다.
-- products.stock 은 상품 화면 표시용으로 남고, SKU 단위 기준값은 이 테이블이다.

create table inventory_items (
  sku text primary key,
  product_id uuid references products (id) on delete set null,
  option_id uuid references product_options (id) on delete set null,
  name text not null,
  quantity integer not null check (quantity >= 0),
  -- 이 수량 이하면 재고 부족으로 본다
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references admin_users (user_id) on delete set null
);

create index inventory_items_low_idx on inventory_items (quantity);

create trigger inventory_items_set_updated_at
  before update on inventory_items
  for each row execute function set_updated_at();

-- 내부 SKU ↔ 채널 상품 식별자 1:1 (REQ005-02)
create table channel_skus (
  sku text not null references inventory_items (sku) on delete cascade,
  channel sales_channel not null,
  external_product_id text not null,
  external_variant_id text,
  created_at timestamptz not null default now(),
  primary key (sku, channel),
  unique (channel, external_product_id, external_variant_id)
);

create table inventory_sync_runs (
  id bigint generated always as identity primary key,
  sku text not null references inventory_items (sku) on delete cascade,
  channel sales_channel not null,
  quantity integer not null,
  status text not null check (status in ('queued', 'success', 'failed')),
  message text,
  job_id uuid references ingestion_jobs (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index inventory_sync_runs_created_idx on inventory_sync_runs (created_at desc);
create index inventory_sync_runs_failed_idx on inventory_sync_runs (created_at desc) where status = 'failed';

alter table inventory_items enable row level security;
alter table channel_skus enable row level security;
alter table inventory_sync_runs enable row level security;

create policy inventory_items_admin_read on inventory_items for select using (is_admin());
create policy channel_skus_admin_read on channel_skus for select using (is_admin());
create policy inventory_sync_runs_admin_read on inventory_sync_runs for select using (is_admin());
