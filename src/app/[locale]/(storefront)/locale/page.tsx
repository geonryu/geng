import type { Metadata } from "next";
import Link from "next/link";

import { StaticPage } from "@/features/legal/components/static-page";
import { localeHref, LOCALES, type Locale } from "@/i18n/config";
import { currentLocale } from "@/i18n/server";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = {
  title: "Language | Gen.G Online Store",
};

const LABELS: Record<Locale, { name: string; desc: string }> = {
  ko: { name: "한국어", desc: "Korean · KRW" },
  en: { name: "English", desc: "영어 · USD" },
};

/** 언어 선택 — 헤더의 지구본 링크 대상. 로케일 접두사를 바꿔 메인으로 보낸다. */
export default async function LocalePage() {
  const locale = await currentLocale();

  return (
    <StaticPage title="언어 선택 · Language">
      <ul className="grid max-w-[560px] gap-3 sm:grid-cols-2">
        {LOCALES.map((value) => {
          const active = value === locale;
          return (
            <li key={value}>
              {/* 로케일을 바꾸는 링크라 LocaleLink(현재 로케일 유지)가 아니라 Link 를 쓴다 */}
              <Link
                href={localeHref(value, "/")}
                hrefLang={value}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-1 rounded-field border px-5 py-4 hover:border-ink",
                  active ? "border-ink" : "border-line",
                )}
              >
                <span className="text-[16px] font-bold text-ink">{LABELS[value].name}</span>
                <span className="text-[13px] text-muted">{LABELS[value].desc}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </StaticPage>
  );
}
