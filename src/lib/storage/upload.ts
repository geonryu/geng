import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 이미지 업로드 (서버 전용) — Supabase Storage 공개 버킷 (0012_storage.sql).
 *
 * 쓰기는 service role 로만 한다. 그래서 호출부(어드민 서버 액션)가 반드시
 * adminForAction() 으로 권한을 확인한 뒤 부른다. 공개 URL 을 돌려준다.
 *
 * 리사이즈·크롭은 브라우저에서 미리 한다 (lib/utils/image-resize.ts) — 서버에 이미지 처리
 * 의존성을 두지 않기 위해서다. 여기서는 형식·크기만 검사한다.
 */
export type ImageBucket = "product-images" | "content-images";

const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export class UploadError extends Error {}

export async function uploadImage(bucket: ImageBucket, file: File, prefix: string): Promise<string> {
  const ext = ALLOWED.get(file.type);
  if (!ext) throw new UploadError("JPG · PNG · WEBP 이미지만 올릴 수 있습니다.");
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) throw new UploadError("이미지는 5MB 이하만 올릴 수 있습니다.");

  const safePrefix = prefix.replace(/[^a-z0-9/_-]/gi, "").replace(/^\/+|\/+$/g, "") || "misc";
  const path = `${safePrefix}/${crypto.randomUUID()}.${ext}`;

  const storage = createAdminClient().storage.from(bucket);
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (error) throw new UploadError(`업로드 실패: ${error.message}`);

  return storage.getPublicUrl(path).data.publicUrl;
}
