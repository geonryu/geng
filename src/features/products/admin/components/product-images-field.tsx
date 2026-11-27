"use client";

import { useId, useState } from "react";

import { Button, buttonClass } from "@/components/ui/button";
import { BoxField } from "@/components/ui/text-field";
import { uploadProductImage } from "@/features/products/admin/actions";
import { cn } from "@/lib/utils/cn";
import { resizeImage } from "@/lib/utils/image-resize";

export type ImageRow = { key: string; src: string; alt: string; uploading?: boolean };

/** 브라우저에서 줄인 뒤 한 장씩 올린다. 업로드 중에는 로컬 미리보기를 보여준다. */
async function resizeAndUpload(productId: string, file: File, aspect?: number) {
  const resized = await resizeImage(file, { maxSize: 2000, aspect });
  const body = new FormData();
  body.set("productId", productId);
  body.set("file", resized);
  const result = await uploadProductImage(body);
  if (!result.url) throw new Error(result.error ?? "업로드에 실패했습니다.");
  return { url: result.url, preview: resized };
}

function Thumb({ src, alt, className }: { src: string; alt: string; className?: string }) {
  // 업로드 직후 blob: 미리보기와 외부 채널 URL 도 그려야 해서 next/image 대신 img 를 쓴다
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={cn("rounded-field border border-line bg-surface-soft object-cover", className)} />;
}

/** 갤러리 이미지 (1:1 가운데 크롭) — 여러 장, 순서 변경, 삭제. 첫 장이 썸네일이 된다. */
export function GalleryField({
  productId,
  rows,
  onChange,
  disabled,
}: {
  productId: string;
  rows: ImageRow[];
  onChange: (update: (rows: ImageRow[]) => ImageRow[]) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);

  async function addFiles(files: File[]) {
    setError(null);
    for (const file of files) {
      const key = crypto.randomUUID();
      const localUrl = URL.createObjectURL(file);
      onChange((current) => [...current, { key, src: localUrl, alt: "", uploading: true }]);
      try {
        const { url } = await resizeAndUpload(productId, file, 1);
        onChange((current) => current.map((row) => (row.key === key ? { ...row, src: url, uploading: false } : row)));
      } catch (e) {
        setError(`${file.name}: ${e instanceof Error ? e.message : "업로드 실패"}`);
        onChange((current) => current.filter((row) => row.key !== key));
      } finally {
        URL.revokeObjectURL(localUrl);
      }
    }
  }

  const move = (index: number, delta: number) =>
    onChange((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 && (
        <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row, index) => (
            <li key={row.key} className="flex gap-3 rounded-field border border-line p-3">
              <div className="relative shrink-0">
                <Thumb src={row.src} alt={row.alt} className="size-24" />
                {row.uploading && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-field bg-white/70 text-[12px] text-ink">업로드 중…</span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p className="text-[12px] text-muted">{index === 0 ? "대표 · 썸네일" : `${index + 1}번째`}</p>
                <BoxField
                  value={row.alt}
                  onChange={(event) => {
                    const alt = event.target.value;
                    onChange((current) => current.map((r) => (r.key === row.key ? { ...r, alt } : r)));
                  }}
                  placeholder="대체 텍스트 (비우면 상품명)"
                  className="h-[34px] px-3 py-1 text-[13px]"
                  aria-label={`${index + 1}번째 이미지 대체 텍스트`}
                />
                <div className="flex gap-1">
                  <Button tone="outline" size="sm" onClick={() => move(index, -1)} disabled={disabled || index === 0} aria-label="앞으로">
                    ↑
                  </Button>
                  <Button tone="outline" size="sm" onClick={() => move(index, 1)} disabled={disabled || index === rows.length - 1} aria-label="뒤로">
                    ↓
                  </Button>
                  <Button
                    tone="outline"
                    size="sm"
                    onClick={() => onChange((current) => current.filter((r) => r.key !== row.key))}
                    disabled={disabled || row.uploading}
                  >
                    삭제
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={inputId} className={cn(buttonClass({ tone: "outline-strong", size: "sm" }), "cursor-pointer")}>
            이미지 추가
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) void addFiles(files);
            }}
          />
          <span className="text-[13px] text-muted">JPG · PNG · WEBP. 1:1 로 가운데를 잘라 2000px 이하로 줄여 올립니다.</span>
        </div>
      )}
      {error && <p className="text-[13px] text-sale">{error}</p>}
    </div>
  );
}

/** 상세 이미지 한 장 (비율 유지, 긴 변 2000px 이하) */
export function DetailImageField({
  productId,
  src,
  onChange,
  onUploadingChange,
  disabled,
}: {
  productId: string;
  src: string | null;
  onChange: (src: string | null) => void;
  onUploadingChange: (uploading: boolean) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);
    onUploadingChange(true);
    try {
      const { url } = await resizeAndUpload(productId, file);
      onChange(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "업로드 실패");
    } finally {
      setPreview(null);
      URL.revokeObjectURL(localUrl);
      onUploadingChange(false);
    }
  }

  const shown = preview ?? src;
  return (
    <div className="flex flex-col gap-3">
      {shown && (
        <div className="relative w-fit">
          <Thumb src={shown} alt="상세 이미지" className="max-h-64 w-auto max-w-full object-contain" />
          {preview && (
            <span className="absolute inset-0 flex items-center justify-center rounded-field bg-white/70 text-[12px] text-ink">업로드 중…</span>
          )}
        </div>
      )}
      {!disabled && (
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={inputId} className={cn(buttonClass({ tone: "outline-strong", size: "sm" }), "cursor-pointer")}>
            {src ? "이미지 교체" : "이미지 선택"}
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          {src && !preview && (
            <Button tone="outline" size="sm" onClick={() => onChange(null)}>
              삭제
            </Button>
          )}
          <span className="text-[13px] text-muted">비율은 그대로 두고 긴 변을 2000px 이하로 줄입니다.</span>
        </div>
      )}
      {error && <p className="text-[13px] text-sale">{error}</p>}
    </div>
  );
}
