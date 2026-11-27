"use client";

import { useActionState, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { LocaleLink } from "@/components/ui/locale-link";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { saveFaq, type SupportFormState } from "@/features/support/admin/actions";
import type { AdminFaq } from "@/features/support/admin/queries";
import { TextArea } from "@/features/support/components/text-area";
import { SUPPORT_CATEGORIES } from "@/features/support/types";

/** FAQ 등록 · 수정 (ADM-CS-003). 같은 분류 안에서 순서 숫자가 작은 것이 위로 온다. */
export function FaqForm({ faq }: { faq?: AdminFaq }) {
  const [state, action, pending] = useActionState<SupportFormState, FormData>(saveFaq, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && !faq) formRef.current?.reset();
  }, [state.ok, faq]);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4 rounded-field border border-line p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-bold text-ink">{faq ? "FAQ 수정" : "새 FAQ"}</h2>
        {faq && (
          <LocaleLink href="/admin/support/faqs" className="text-[13px] text-muted hover:text-ink hover:underline">
            새 FAQ 쓰기
          </LocaleLink>
        )}
      </div>
      {faq && <input type="hidden" name="id" value={faq.id} />}

      <div className="grid gap-4 md:grid-cols-[200px_120px_1fr]">
        <FormField label="분류" required>
          <SelectField name="category" defaultValue={faq?.category ?? SUPPORT_CATEGORIES[0]} required>
            {SUPPORT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </SelectField>
        </FormField>
        <FormField label="순서">
          <BoxField name="sortOrder" type="number" min={0} max={9999} defaultValue={faq?.sortOrder ?? 0} />
        </FormField>
        <FormField label="질문" required>
          <BoxField name="question" defaultValue={faq?.question} maxLength={300} required />
        </FormField>
      </div>

      <FormField label="답변" required>
        <TextArea name="answer" defaultValue={faq?.answer} required className="min-h-[160px]" />
      </FormField>

      <div className="flex flex-wrap items-center gap-5 text-[14px] text-ink">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isPublished" defaultChecked={faq?.isPublished ?? true} className="size-4 accent-ink" />
          게시
        </label>
        <span className="ml-auto flex items-center gap-3">
          {(state.error || state.message) && (
            <span className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</span>
          )}
          <Button type="submit" size="md" disabled={pending}>
            {pending ? "저장 중…" : faq ? "수정 저장" : "등록"}
          </Button>
        </span>
      </div>
    </form>
  );
}
