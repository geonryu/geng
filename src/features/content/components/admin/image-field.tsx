"use client";

import Image from "next/image";
import { useId, useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button";
import { BoxField } from "@/components/ui/text-field";
import { uploadContentImage } from "@/features/content/actions";
import { cn } from "@/lib/utils/cn";
import { resizeImage } from "@/lib/utils/image-resize";

/**
 * 콘텐츠 이미지 입력. 파일을 고르면 브라우저에서 긴 변 2400px 이하로 줄여(REQ004-01)
 * content-images 버킷에 올리고, 받은 공개 URL 을 hidden 값으로 폼에 싣는다.
 * 이미 사이트에 있는 정적 이미지(/assets/…)는 경로를 직접 적어도 된다.
 */
export function ContentImageField({
  name,
  folder,
  defaultValue = "",
  aspectClass = "aspect-[369/400]",
}: {
  name: string;
  folder: "banners" | "releases";
  defaultValue?: string;
  /** 미리보기 비율 — 스토어에 놓이는 자리와 맞춘다 */
  aspectClass?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string>();
  const [uploading, startUpload] = useTransition();

  const onFile = (file: File) => {
    setError(undefined);
    startUpload(async () => {
      try {
        const resized = await resizeImage(file, { maxSize: 2400 });
        const body = new FormData();
        body.set("file", resized);
        body.set("folder", folder);
        const result = await uploadContentImage(body);
        if (result.url) setValue(result.url);
        else setError(result.error ?? "업로드하지 못했습니다.");
      } catch {
        setError("이미지를 읽지 못했습니다. JPG · PNG · WEBP 파일인지 확인하세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-4">
        <div
          className={cn(
            "relative w-[160px] shrink-0 overflow-hidden rounded-field border border-line bg-surface-soft",
            aspectClass,
          )}
        >
          {value ? (
            <Image src={value} alt="" fill unoptimized sizes="160px" className="object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-[12px] text-muted">이미지 없음</span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label htmlFor={id} className={cn(buttonClass({ tone: "outline-strong", size: "sm" }), "w-fit cursor-pointer")}>
            {uploading ? "올리는 중…" : value ? "이미지 바꾸기" : "이미지 올리기"}
          </label>
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
          <p className="text-[12px] text-muted">JPG · PNG · WEBP. 긴 변 2400px 로 자동으로 줄여 올립니다 (5MB 이하).</p>
          <BoxField
            name={name}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="또는 /assets/… 경로"
            required
          />
          {error && <p className="text-[13px] text-sale">{error}</p>}
        </div>
      </div>
    </div>
  );
}
