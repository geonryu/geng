"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import type { SupportFormState } from "@/features/support/admin/actions";
import { TextArea } from "@/features/support/components/text-area";

/** 답변 입력 — 1:1 문의 · 상품 Q&A 공용. 저장하면 답변완료로 바뀐다. */
export function AnswerForm({
  action,
  id,
  defaultValue = "",
  answered,
}: {
  action: (prev: SupportFormState, formData: FormData) => Promise<SupportFormState>;
  id: string;
  defaultValue?: string;
  answered: boolean;
}) {
  const [state, formAction, pending] = useActionState<SupportFormState, FormData>(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <TextArea name="answer" defaultValue={defaultValue} required maxLength={5000} className="min-h-[120px]" placeholder="답변 내용을 입력하세요." />
      <div className="flex items-center justify-end gap-3">
        {(state.error || state.message) && (
          <p className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</p>
        )}
        <Button type="submit" size="sm" className="px-4" disabled={pending}>
          {pending ? "저장 중…" : answered ? "답변 수정" : "답변 등록"}
        </Button>
      </div>
    </form>
  );
}
