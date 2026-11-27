/**
 * 브라우저 이미지 리사이즈 · 크롭 (REQ004-01) — 업로드 전에 Client Component 에서 호출한다.
 *
 * - 긴 변을 maxSize 이하로 줄인다 (기본 2000px). 작은 이미지는 키우지 않는다.
 * - aspect 를 주면 가운데 기준으로 그 비율로 자른다 (상품 썸네일은 1:1).
 * - 결과는 WEBP(지원 안 되면 JPEG) File 이다.
 *
 * canvas 만 쓴다 — 서버 이미지 처리 의존성을 두지 않는다.
 */
export async function resizeImage(
  file: File,
  options: { maxSize?: number; aspect?: number; quality?: number } = {},
): Promise<File> {
  const { maxSize = 2000, aspect, quality = 0.88 } = options;
  const bitmap = await createImageBitmap(file);

  // 1) 크롭 영역 (가운데 기준)
  let sx = 0;
  let sy = 0;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (aspect) {
    const current = sw / sh;
    if (current > aspect) {
      sw = Math.round(sh * aspect);
      sx = Math.round((bitmap.width - sw) / 2);
    } else if (current < aspect) {
      sh = Math.round(sw / aspect);
      sy = Math.round((bitmap.height - sh) / 2);
    }
  }

  // 2) 축소 비율
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const width = Math.round(sw * scale);
  const height = Math.round(sh * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("이미지를 처리할 수 없는 브라우저입니다.");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
  bitmap.close();

  const blob = await toBlob(canvas, "image/webp", quality).catch(() => toBlob(canvas, "image/jpeg", quality));
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const base = file.name.replace(/\.[^.]+$/, "") || "image";
  return new File([blob], `${base}.${ext}`, { type: blob.type });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob && blob.type === type ? resolve(blob) : reject(new Error(`${type} 미지원`))),
      type,
      quality,
    );
  });
}
