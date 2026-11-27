"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { BoxField } from "@/components/ui/text-field";
import { saveShowcaseTab, type ContentFormState } from "@/features/content/actions";
import { useLocale } from "@/i18n/locale-context";

/** 진열 탭 추가 · 이름 바꾸기 (ADM-CONT-003). */
export function ShowcaseTabForm({
  section,
  tab,
}: {
  section: "popular" | "product";
  tab?: { id: string; label: string };
}) {
  const locale = useLocale();
  const [state, action, pending] = useActionState<ContentFormState, FormData>(saveShowcaseTab, {});

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="section" value={section} />
      {tab && <input type="hidden" name="id" value={tab.id} />}
      <div className="flex gap-2">
        <BoxField
          key={tab?.id ?? "new"}
          name="label"
          defaultValue={tab?.label}
          placeholder={tab ? "탭 이름" : "새 탭 이름 (예: NEW)"}
          maxLength={30}
          required
        />
        <Button type="submit" size="md" tone={tab ? "outline-strong" : "solid"} disabled={pending}>
          {pending ? "저장 중…" : tab ? "이름 바꾸기" : "탭 추가"}
        </Button>
      </div>
      {(state.error || state.message) && (
        <p className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</p>
      )}
    </form>
  );
}
