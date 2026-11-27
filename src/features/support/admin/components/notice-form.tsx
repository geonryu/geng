"use client";

import { useActionState, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { LocaleLink } from "@/components/ui/locale-link";
import { BoxField } from "@/components/ui/text-field";
import { saveNotice, type SupportFormState } from "@/features/support/admin/actions";
import type { AdminNotice } from "@/features/support/admin/queries";
import { TextArea } from "@/features/support/components/text-area";

/** 공지 등록 · 수정 (ADM-CS-002). 게시를 켜면 스토어프론트 공지사항에 바로 나온다. */
export function NoticeForm({ notice }: { notice?: AdminNotice }) {
  const [state, action, pending] = useActionState<SupportFormState, FormData>(saveNotice, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && !notice) formRef.current?.reset();
  }, [state.ok, notice]);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4 rounded-field border border-line p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-bold text-ink">{notice ? "공지 수정" : "새 공지"}</h2>
        {notice && (
          <LocaleLink href="/admin/support/notices" className="text-[13px] text-muted hover:text-ink hover:underline">
            새 공지 쓰기
          </LocaleLink>
        )}
      </div>
      {notice && <input type="hidden" name="id" value={notice.id} />}

      <FormField label="제목" required>
        <BoxField name="title" defaultValue={notice?.title} maxLength={200} required />
      </FormField>
      <FormField label="본문" required>
        <TextArea name="body" defaultValue={notice?.body} required className="min-h-[240px]" />
      </FormField>

      <div className="flex flex-wrap items-center gap-5 text-[14px] text-ink">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isPinned" defaultChecked={notice?.isPinned ?? false} className="size-4 accent-ink" />
          상단 고정
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isPublished" defaultChecked={notice?.isPublished ?? true} className="size-4 accent-ink" />
          게시
        </label>
        <span className="ml-auto flex items-center gap-3">
          {(state.error || state.message) && (
            <span className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</span>
          )}
          <Button type="submit" size="md" disabled={pending}>
            {pending ? "저장 중…" : notice ? "수정 저장" : "등록"}
          </Button>
        </span>
      </div>
    </form>
  );
}
