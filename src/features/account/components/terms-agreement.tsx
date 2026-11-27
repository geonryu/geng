"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { ChevronRightIcon, ChevronToggleIcon } from "@/components/ui/icons";
import { LocaleLink } from "@/components/ui/locale-link";
import { PRIVACY, TERMS as TERMS_DOC } from "@/features/legal/policies";
import type { PolicyDocument } from "@/features/legal/types";

/**
 * 약관 동의 — node 277:8013
 * 전체 동의 행은 사각 체크(check02)에 아래 테두리, 개별 항목은 원형 체크(check01)에
 * 우측 셰브런으로 약관 전문을 연다. 쇼핑정보 수신은 하위 채널 두 개를 품는다.
 *
 * 개별 체크박스는 name="terms" 를 달아 FormData 로 그대로 넘어간다
 * (서버 액션이 formData.getAll("terms") 로 읽는다). "전체 동의" 행은 조작용이라
 * name 을 주지 않는다.
 */
const TERMS = [
  { id: "service", label: "[필수] 이용약관 동의", required: true },
  { id: "privacy", label: "[필수] 개인정보 수집 및 이용 동의", required: true },
  { id: "marketing", label: "[선택] 쇼핑정보 수신 동의", required: false },
] as const;

/** 전문 보기 — 필수 약관은 정책 페이지와 같은 원문, 선택 항목은 짧은 안내만 둔다. */
const TERM_DOCS: Partial<Record<string, { doc: PolicyDocument; href: string }>> = {
  service: { doc: TERMS_DOC, href: "/terms" },
  privacy: { doc: PRIVACY, href: "/privacy" },
};

const MARKETING_DESCRIPTION =
  "할인 · 이벤트 · 신상품 소식 등 쇼핑 정보를 SMS 또는 이메일로 받아보실 수 있습니다. 동의하지 않아도 회원가입과 서비스 이용에는 제한이 없으며, 수신 동의는 마이페이지에서 언제든 철회할 수 있습니다.";

const MARKETING_CHANNELS = [
  { id: "sms", label: "SMS 수신" },
  { id: "email", label: "이메일 수신" },
] as const;

export function TermsAgreement({
  defaultChecked = [],
  error,
}: {
  defaultChecked?: string[];
  error?: string[];
}) {
  const [checked, setChecked] = useState<string[]>(defaultChecked);
  const [openTerm, setOpenTerm] = useState<string | null>(null);

  const allIds = [
    ...TERMS.map((term) => term.id),
    ...MARKETING_CHANNELS.map((channel) => channel.id),
  ];
  const allChecked = allIds.every((id) => checked.includes(id));

  const toggle = (id: string) =>
    setChecked((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
    );

  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-[45px] items-center gap-[10px] border-b border-line bg-white">
        <Checkbox
          shape="square"
          checked={allChecked}
          onChange={() => setChecked(allChecked ? [] : allIds)}
        />
        <span className="text-[14px] text-ink">
          모든 약관을 확인하고 전체 동의합니다.
        </span>
      </label>

      <div className="flex flex-col">
        {TERMS.map((term) => (
          <div key={term.id} className="flex flex-col">
            <div className="flex items-center justify-between py-3">
              <label className="flex items-center gap-2">
                <Checkbox
                  shape="circle"
                  name="terms"
                  value={term.id}
                  checked={checked.includes(term.id)}
                  onChange={() => toggle(term.id)}
                />
                <span className="text-[14px] text-muted">{term.label}</span>
              </label>
              <button
                type="button"
                aria-label={`${term.label} 전문 보기`}
                aria-expanded={openTerm === term.id}
                aria-controls={`term-body-${term.id}`}
                onClick={() =>
                  setOpenTerm((id) => (id === term.id ? null : term.id))
                }
                className="text-muted"
              >
                {openTerm === term.id ? (
                  <ChevronToggleIcon direction="up" />
                ) : (
                  <ChevronRightIcon />
                )}
              </button>
            </div>

            {openTerm === term.id && (
              <div
                id={`term-body-${term.id}`}
                className="mb-2 max-h-[180px] overflow-y-auto rounded-field bg-surface-soft p-4 text-[13px] text-muted"
              >
                <TermBody id={term.id} />
              </div>
            )}

            {term.id === "marketing" && (
              <div className="flex items-center gap-6 px-7 py-2">
                {MARKETING_CHANNELS.map((channel) => (
                  <label key={channel.id} className="flex items-center gap-2">
                    <Checkbox
                      shape="circle"
                      name="terms"
                      value={channel.id}
                      checked={checked.includes(channel.id)}
                      onChange={() => toggle(channel.id)}
                    />
                    <span className="text-[14px] text-muted">
                      {channel.label}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {error?.map((message) => (
        <p key={message} className="text-[13px] text-sale">
          {message}
        </p>
      ))}
    </div>
  );
}

function TermBody({ id }: { id: string }) {
  const entry = TERM_DOCS[id];
  if (!entry) return <p>{MARKETING_DESCRIPTION}</p>;

  const { doc, href } = entry;
  return (
    <div className="flex flex-col gap-3 text-[13px]/[1.6]">
      <p className="flex items-center justify-between gap-2">
        <span className="font-bold text-ink">{doc.title}</span>
        <LocaleLink
          href={href}
          target="_blank"
          className="shrink-0 text-ink underline"
        >
          전체 페이지로 보기
        </LocaleLink>
      </p>
      {doc.intro && <p>{doc.intro}</p>}
      {doc.sections.map((section) => (
        <div key={section.heading} className="flex flex-col gap-1">
          <p className="font-bold text-ink">{section.heading}</p>
          {section.paragraphs?.map((text) => <p key={text}>{text}</p>)}
          {section.bullets?.map((item) => <p key={item}>∙ {item}</p>)}
          {section.table?.rows.map((row) => (
            <p key={row.join("|")}>
              ∙{" "}
              {row
                .map((cell, index) => `${section.table?.head[index] ?? ""}: ${cell}`)
                .join(" / ")}
            </p>
          ))}
          {section.after?.map((text) => <p key={text}>{text}</p>)}
        </div>
      ))}
    </div>
  );
}
