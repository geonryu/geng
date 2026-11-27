-- 0016_search — 검색 키워드 매핑 (REQ003-01 기본형)
--
-- 상품명에 없는 말(선수명 · 애칭 · 오타)로 검색해도 상품이 나오게 한다.
-- keyword 또는 synonyms 중 하나와 검색어가 일치하면 매핑된 상품을 결과 앞쪽에 둔다.

create table search_keywords (
  id uuid primary key default gen_random_uuid(),
  keyword text not null unique check (length(trim(keyword)) > 0),
  synonyms text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger search_keywords_set_updated_at before update on search_keywords
  for each row execute function set_updated_at();

create table search_keyword_products (
  keyword_id uuid not null references search_keywords (id) on delete cascade,
  product_id uuid not null references products (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (keyword_id, product_id)
);

alter table search_keywords enable row level security;
alter table search_keyword_products enable row level security;

create policy search_keywords_public_read on search_keywords for select using (is_active or is_admin());
create policy search_keyword_products_public_read on search_keyword_products for select using (true);
