-- 0013_support — 고객센터(공지 · FAQ · 1:1 문의) · 상품후기 작성 자격
--
-- 소유권: 내 DB. 쓰기는 회원 본인(문의 · Q&A 작성)과 어드민 서버 액션(service role)만.

-- ── 공지사항 ──────────────────────────────────────────────────────────────
create table notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  body text not null,
  is_pinned boolean not null default false,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notices_list_idx on notices (is_published, is_pinned desc, published_at desc);
create trigger notices_set_updated_at before update on notices for each row execute function set_updated_at();

-- ── FAQ ───────────────────────────────────────────────────────────────────
create table faqs (
  id uuid primary key default gen_random_uuid(),
  -- 주문/결제 · 배송 · 교환/반품 · 회원 · 상품 · 기타
  category text not null,
  question text not null check (length(trim(question)) > 0),
  answer text not null,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index faqs_list_idx on faqs (category, sort_order);
create trigger faqs_set_updated_at before update on faqs for each row execute function set_updated_at();

-- ── 1:1 문의 ──────────────────────────────────────────────────────────────
create table inquiries (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members (id) on delete cascade,
  order_no text,
  category text not null,
  title text not null check (length(trim(title)) > 0),
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'answered')),
  answer_body text,
  answered_at timestamptz,
  answered_by uuid references admin_users (user_id) on delete set null,
  created_at timestamptz not null default now(),

  constraint inquiries_answer_consistent check (
    (status = 'pending' and answer_body is null) or (status = 'answered' and answer_body is not null)
  )
);

create index inquiries_member_idx on inquiries (member_id, created_at desc);
create index inquiries_pending_idx on inquiries (created_at) where status = 'pending';

-- ── 상품후기: 배송완료 주문 상품당 1개 ───────────────────────────────────────
alter table product_reviews add column order_item_id uuid unique references order_items (id) on delete set null;
alter table product_reviews add column rating integer check (rating between 1 and 5);

-- 회원 직접 insert 를 막고, 자격을 확인하는 함수로만 쓴다.
drop policy product_reviews_insert_own on product_reviews;

create function create_review(
  p_order_item_id uuid,
  p_rating integer,
  p_title text,
  p_body text,
  p_image_src text default null
) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  v_member uuid := auth.uid();
  v_item record;
  v_id uuid;
begin
  select oi.product_id, oi.option_label, o.member_id, o.status
    into v_item
    from order_items oi join orders o on o.id = oi.order_id
    where oi.id = p_order_item_id;

  if not found or v_item.member_id is distinct from v_member then
    raise exception 'review_not_allowed' using errcode = 'P0001';
  end if;
  if v_item.status <> 'delivered' then
    raise exception 'review_not_delivered' using errcode = 'P0001';
  end if;
  if exists (select 1 from product_reviews where order_item_id = p_order_item_id) then
    raise exception 'review_exists' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_body), '') = '' then
    raise exception 'review_body_required' using errcode = 'P0001';
  end if;

  insert into product_reviews (product_id, member_id, order_item_id, author, option_label, title, body, image_src, rating)
  select v_item.product_id, v_member, p_order_item_id,
         -- 작성자 표기는 이름 첫 글자 + 마스킹 (류****)
         left(m.name, 1) || '****', v_item.option_label, nullif(trim(p_title), ''), trim(p_body),
         p_image_src, p_rating
    from members m where m.id = v_member
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function create_review(uuid, integer, text, text, text) from public, anon;
grant execute on function create_review(uuid, integer, text, text, text) to authenticated;

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table notices enable row level security;
alter table faqs enable row level security;
alter table inquiries enable row level security;

create policy notices_public_read on notices for select using (is_published);
create policy notices_admin_read on notices for select using (is_admin());
create policy faqs_public_read on faqs for select using (is_published);
create policy faqs_admin_read on faqs for select using (is_admin());

create policy inquiries_select_own on inquiries for select using (auth.uid() = member_id);
create policy inquiries_insert_own on inquiries for insert
  with check (auth.uid() = member_id and status = 'pending' and answer_body is null and answered_at is null);
create policy inquiries_admin_read on inquiries for select using (is_admin());

create policy product_questions_admin_read on product_questions for select using (is_admin());
