"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { LocaleLink } from "@/components/ui/locale-link";
import { BoxField } from "@/components/ui/text-field";
import { saveKeyword, type KeywordFormState } from "@/features/search/actions";
import type { AdminKeyword } from "@/features/search/admin-queries";
import { localeHref } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";

/** 키워드 등록 · 수정. 새로 등록하면 바로 그 키워드의 상품 매핑 화면으로 넘어간다. */
export function KeywordForm({ keyword }: { keyword?: AdminKeyword }) {
  const [state, action, pending] = useActionState<KeywordFormState, FormData>(saveKeyword, {});
  const router = useRouter();
  const locale = useLocale();

  useEffect(() => {
    if (state.ok && state.id && !keyword) {
      router.push(localeHref(locale, `/admin/search/keywords?edit=${state.id}`));
    }
  }, [state.ok, state.id, keyword, router, locale]);

  return (
    <form action={action} className="flex flex-col gap-4 rounded-field border border-line p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-bold text-ink">{keyword ? `'${keyword.keyword}' 수정` : "새 키워드"}</h2>
        {keyword && (
          <LocaleLink href="/admin/search/keywords" className="text-[13px] text-muted hover:text-ink hover:underline">
            새 키워드 등록
          </LocaleLink>
        )}
      </div>
      {keyword && <input type="hidden" name="id" value={keyword.id} />}

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <FormField label="키워드" required>
          <BoxField name="keyword" defaultValue={keyword?.keyword} maxLength={50} required placeholder="예: 페이커" />
        </FormField>
        <FormField label="동의어 (쉼표로 구분)">
          <BoxField name="synonyms" defaultValue={keyword?.synonyms.join(", ")} placeholder="예: faker, 페이커유니폼" />
        </FormField>
      </div>
      <p className="text-[12px] text-muted">
        검색어가 키워드나 동의어 중 하나와 같으면(대소문자 무시) 매핑한 상품이 검색결과 맨 앞에 나옵니다.
      </p>

      <div className="flex flex-wrap items-center gap-5 text-[14px] text-ink">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isActive" defaultChecked={keyword?.isActive ?? true} className="size-4 accent-ink" />
          사용
        </label>
        <span className="ml-auto flex items-center gap-3">
          {(state.error || state.message) && (
            <span className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</span>
          )}
          <Button type="submit" size="md" disabled={pending}>
            {pending ? "저장 중…" : keyword ? "수정 저장" : "등록"}
          </Button>
        </span>
      </div>
    </form>
  );
}
