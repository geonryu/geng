-- 0012_storage — 이미지 업로드 버킷 (REQ004-01 상품 이미지 · REQ002-01 배너)
--
-- 공개 버킷: 누구나 URL 로 읽는다. 쓰기 정책은 두지 않는다 — 업로드는 어드민 서버 액션이
-- service role 로만 한다 (src/lib/storage/upload.ts). 리사이즈·크롭은 브라우저에서 미리 한다.

insert into storage.buckets (id, name, public)
values
  ('product-images', 'product-images', true),
  ('content-images', 'content-images', true)
on conflict (id) do nothing;
