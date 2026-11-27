import type { Metadata } from "next";

import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { FaqView } from "@/features/support/components/faq-view";
import { SupportShell } from "@/features/support/components/support-shell";
import { listFaqs } from "@/features/support/queries";
import { SUPPORT_CATEGORIES } from "@/features/support/types";

export const metadata: Metadata = {
  title: "FAQ | Gen.G Online Store",
};

/** 자주 묻는 질문 — **Figma 시안 없음**. 헤더 GNB 의 Q&A 가 여기로 온다. */
export default async function FaqPage() {
  const faqs = await listFaqs();

  return (
    <SupportShell active="/support/faq">
      <FaqView faqs={faqs} categories={SUPPORT_CATEGORIES} />

      <div className="flex flex-col items-center gap-4 rounded-field bg-surface-soft px-6 py-8 text-center">
        <p className="text-[14px] text-ink">원하는 답을 찾지 못하셨나요?</p>
        <LocaleLink href="/support/inquiry" className={buttonClass({ tone: "solid", size: "md", className: "w-full max-w-[300px]" })}>
          1:1 문의하기
        </LocaleLink>
        <p className="text-[13px] text-muted">
          운영시간 평일 AM 10:00 ~ PM 12:00, PM 01:00 ~ 05:00 (주말 · 공휴일 휴무)
        </p>
      </div>
    </SupportShell>
  );
}
