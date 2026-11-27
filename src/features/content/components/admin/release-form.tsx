"use client";

import { startTransition, useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { saveRelease, type ContentFormState } from "@/features/content/actions";
import type { AdminReleaseRow } from "@/features/content/admin-queries";
import { ActiveCheckbox } from "@/features/content/components/admin/active-checkbox";
import { ContentImageField } from "@/features/content/components/admin/image-field";
import { PeriodFields } from "@/features/content/components/admin/period-fields";
import { useLocale } from "@/i18n/locale-context";

/** 릴리즈 스트립 카드 등록 · 수정 (ADM-CONT-002). */
export function ReleaseForm({ item }: { item?: AdminReleaseRow }) {
  const locale = useLocale();
  const [state, action, pending] = useActionState<ContentFormState, FormData>(saveRelease, {});

  return (
    <form
      // action 대신 onSubmit 으로 넘긴다 — React 19 의 폼 자동 초기화를 피해
      // 검증 오류가 나도 입력한 값이 남게 한다.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => action(formData));
      }}
      className="flex flex-col gap-6 rounded-field border border-line p-6"
    >
      <input type="hidden" name="locale" value={locale} />
      {item && <input type="hidden" name="id" value={item.id} />}

      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_140px]">
        <FormField label="라벨 (윗줄, 작은 글씨)" required>
          <BoxField name="label" defaultValue={item?.label} placeholder="2026 1st Official Uniform" required />
        </FormField>
        <FormField label="문구 (아랫줄)" required>
          <BoxField name="title" defaultValue={item?.title} placeholder="키링 증정 이벤트 진행중!" required />
        </FormField>
        <FormField label="순서 (작을수록 앞)">
          <BoxField name="sortOrder" type="number" min={0} defaultValue={item?.sort_order ?? ""} placeholder="맨 뒤" />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="링크" required>
          <BoxField name="href" defaultValue={item?.href} placeholder="/events/… 또는 https://…" required />
        </FormField>
        <FormField label="이미지 대체 텍스트">
          <BoxField name="imageAlt" defaultValue={item?.image_alt} placeholder="이미지를 설명하는 문장" />
        </FormField>
      </div>

      <FormField label="썸네일 이미지 (정사각 권장)" required>
        <ContentImageField name="imageSrc" folder="releases" defaultValue={item?.image_src} aspectClass="aspect-square" />
      </FormField>

      <PeriodFields startsAt={item?.starts_at} endsAt={item?.ends_at} />

      <ActiveCheckbox defaultChecked={item?.is_active ?? false} hint="노출을 켜도 노출 기간 밖이면 보이지 않습니다." />

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
        {state.error && <p className="text-[13px] text-sale">{state.error}</p>}
        {state.message && <p className="text-[13px] text-ink">{state.message}</p>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "저장 중…" : item ? "저장" : "카드 만들기"}
        </Button>
      </div>
    </form>
  );
}
