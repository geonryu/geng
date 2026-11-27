"use client";

import Image from "next/image";
import { startTransition, useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { createReview, type ReviewFormState } from "@/features/products/review-actions";
import type { ReviewableItem } from "@/features/products/review-queries";
import { resizeImage } from "@/lib/utils/image-resize";
import { cn } from "@/lib/utils/cn";

/**
 * 작성 가능한 후기 한 건 — 시안 없음. 마이페이지 후기 목록 행과 같은 구성에
 * "후기 작성" 을 누르면 폼이 펼쳐진다. 사진은 브라우저에서 1600px 로 줄여 보낸다.
 */
export function ReviewWriteItem({ item }: { item: ReviewableItem }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(createReview, {});
  const [rating, setRating] = useState(5);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    const formData = new FormData(event.currentTarget);
    const photo = formData.get("photo");

    if (photo instanceof File && photo.size > 0) {
      setPreparing(true);
      try {
        formData.set("photo", await resizeImage(photo, { maxSize: 1600 }));
      } catch {
        setLocalError("사진을 처리하지 못했습니다. 다른 사진을 골라 주세요.");
        setPreparing(false);
        return;
      }
      setPreparing(false);
    }

    startTransition(() => action(formData));
  }

  const busy = pending || preparing;
  const error = localError ?? state.error;

  return (
    <li className="flex flex-col gap-4 border-b border-line py-5">
      <div className="flex items-center gap-4">
        <div className="relative size-[60px] shrink-0 overflow-hidden rounded-field bg-surface-soft">
          {item.thumbnailSrc && (
            <Image src={item.thumbnailSrc} alt="" fill sizes="60px" className="object-cover" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-[14px] font-bold text-ink">{item.productName}</p>
          <p className="text-[13px] text-muted">
            {item.optionLabel ? `옵션 · ${item.optionLabel} · ` : ""}
            주문 {item.orderedAt.slice(0, 10).replace(/-/g, ".")}
          </p>
        </div>
        {state.ok ? (
          <span className="text-[13px] text-ink">작성 완료</span>
        ) : (
          <Button tone={open ? "outline" : "outline-strong"} size="sm" onClick={() => setOpen((value) => !value)}>
            {open ? "닫기" : "후기 작성"}
          </Button>
        )}
      </div>

      {state.ok ? (
        <p role="status" className="text-[13px] text-ink">
          {state.message}
        </p>
      ) : (
        open && (
          <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-field border border-line p-5">
            <input type="hidden" name="orderItemId" value={item.orderItemId} />
            <input type="hidden" name="rating" value={rating} />

            <FormField label="별점" required>
              <div role="radiogroup" aria-label="별점" className="flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value}점`}
                    onClick={() => setRating(value)}
                    className={cn("text-[24px] leading-none", value <= rating ? "text-ink" : "text-line")}
                  >
                    ★
                  </button>
                ))}
              </div>
            </FormField>

            <FormField label="제목">
              <BoxField name="title" maxLength={100} placeholder="한 줄 요약 (선택)" />
            </FormField>

            <FormField label="후기 내용" required>
              <textarea
                name="body"
                required
                minLength={10}
                maxLength={2000}
                placeholder="사이즈 · 착용감 · 품질 등 상품에 대한 솔직한 후기를 남겨주세요. (10자 이상)"
                className="min-h-[140px] w-full resize-y rounded-field border border-line bg-white px-5 py-[14px] text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </FormField>

            <FormField label="사진 (선택)">
              <input
                type="file"
                name="photo"
                accept="image/jpeg,image/png,image/webp"
                className="text-[13px] text-muted file:mr-3 file:h-[30px] file:rounded-field file:border file:border-muted file:bg-white file:px-2 file:text-[13px] file:text-muted"
              />
              <p className="text-[12px] text-muted">JPG · PNG · WEBP, 1장. 긴 변 1600px 로 줄여 올라갑니다.</p>
            </FormField>

            {error && <p className="text-[13px] text-sale">{error}</p>}

            <div className="flex justify-end">
              <Button type="submit" size="md" disabled={busy} className="min-w-[140px]">
                {preparing ? "사진 준비 중…" : pending ? "등록 중…" : "후기 등록"}
              </Button>
            </div>
          </form>
        )
      )}
    </li>
  );
}
