"use client";

import { useId, useState } from "react";

import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

/**
 * 파일 업로드 영역 — CSV 인제스트 1단계 (업로드 → 미리보기 → 확인 → 커밋).
 * surface-soft 배경에 muted 점선 테두리. 끌어다 놓기와 파일 선택을 모두 받는다.
 */
export function UploadDropzone({
  accept,
  hint,
  onFile,
  className,
}: {
  accept: string;
  hint?: string;
  onFile: (file: File) => void;
  className?: string;
}) {
  const id = useId();
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
      className={cn(
        "flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-field border border-dashed p-6 text-center transition-colors",
        dragging ? "border-ink bg-white" : "border-muted bg-surface-soft",
        className,
      )}
    >
      <p className="text-[16px] font-medium text-ink">파일을 끌어다 놓으세요</p>
      {hint && <p className="text-[13px] text-muted">{hint}</p>}
      <label htmlFor={id} className={cn(buttonClass({ tone: "outline", size: "sm" }), "cursor-pointer")}>
        파일 선택
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}
