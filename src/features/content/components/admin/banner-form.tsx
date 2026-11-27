"use client";

import { startTransition, useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { saveBanner, type ContentFormState } from "@/features/content/actions";
import type { AdminBannerRow, BannerSlot } from "@/features/content/admin-queries";
import { ActiveCheckbox } from "@/features/content/components/admin/active-checkbox";
import { ContentImageField } from "@/features/content/components/admin/image-field";
import { PeriodFields } from "@/features/content/components/admin/period-fields";
import { useLocale } from "@/i18n/locale-context";

const TEXTAREA_CLASS =
  "min-h-[96px] w-full rounded-field border border-line bg-white px-5 py-[14px] text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none";

/** 배너 등록 · 수정 (ADM-CONT-001). 새로 만들면 저장 뒤 수정 화면으로 넘어간다. */
export function BannerForm({ banner, defaultSlot = "main" }: { banner?: AdminBannerRow; defaultSlot?: BannerSlot }) {
  const locale = useLocale();
  const [state, action, pending] = useActionState<ContentFormState, FormData>(saveBanner, {});
  const [slot, setSlot] = useState<BannerSlot>(banner?.slot ?? defaultSlot);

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
      {banner && <input type="hidden" name="id" value={banner.id} />}

      <div className="grid gap-4 sm:grid-cols-[200px_1fr_140px]">
        <FormField label="위치" required>
          <SelectField name="slot" value={slot} onChange={(event) => setSlot(event.target.value as BannerSlot)}>
            <option value="main">메인 배너</option>
            <option value="sub">서브 배너</option>
          </SelectField>
        </FormField>
        <FormField label="링크" required>
          <BoxField name="href" defaultValue={banner?.href} placeholder="/products/… 또는 https://…" required />
        </FormField>
        <FormField label="순서 (작을수록 앞)">
          <BoxField name="sortOrder" type="number" min={0} defaultValue={banner?.sort_order ?? ""} placeholder="맨 뒤" />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={slot === "main" ? "제목 (한 줄에 한 행, 최대 4줄)" : "관리용 이름"} required>
          <textarea
            name="titleLines"
            defaultValue={banner?.title_lines.join("\n")}
            className={TEXTAREA_CLASS}
            placeholder={slot === "main" ? "2026 2nd Official\nPlayer Uniform" : "젠랑이 서브 배너"}
            required
          />
          {slot === "sub" && (
            <p className="text-[12px] text-muted">서브 배너는 문구가 이미지에 들어가 있어 이 값은 스토어에 보이지 않습니다. 어드민 · 예약 목록의 이름으로 쓰입니다.</p>
          )}
        </FormField>
        <div className="flex flex-col gap-4">
          {slot === "main" && (
            <FormField label="부제">
              <BoxField name="subtitle" defaultValue={banner?.subtitle ?? ""} placeholder="SHOW YOUR LIGHT" />
            </FormField>
          )}
          <FormField label="이미지 대체 텍스트">
            <BoxField name="imageAlt" defaultValue={banner?.image_alt} placeholder="이미지를 설명하는 문장 (스크린리더용)" />
          </FormField>
        </div>
      </div>

      <FormField label={slot === "main" ? "이미지 (PC 369×400 · MO 정사각)" : "이미지 (562×336, 문구 포함)"} required>
        <ContentImageField
          name="imageSrc"
          folder="banners"
          defaultValue={banner?.image_src}
          aspectClass={slot === "main" ? "aspect-[369/400]" : "aspect-[562/336]"}
        />
      </FormField>

      <PeriodFields startsAt={banner?.starts_at} endsAt={banner?.ends_at} />

      <ActiveCheckbox
        defaultChecked={banner?.is_active ?? false}
        hint="노출을 켜도 노출 기간 밖이면 보이지 않습니다. 정해진 시각에 켜고 끄려면 예약 캘린더(/admin/schedules)를 쓰세요."
      />

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
        {state.error && <p className="text-[13px] text-sale">{state.error}</p>}
        {state.message && <p className="text-[13px] text-ink">{state.message}</p>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "저장 중…" : banner ? "저장" : "배너 만들기"}
        </Button>
      </div>
    </form>
  );
}
