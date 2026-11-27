"use client";

import { useState } from "react";

import { Accordion } from "@/components/ui/accordion";
import { EmptyState } from "@/components/ui/empty-state";
import { PillTabs } from "@/components/ui/tabs";
import type { Faq } from "@/features/support/types";

/** FAQ — 분류 탭(TAP_ver2 outline, node 290:13127) + 안내 아코디언(node 349:18200). */
export function FaqView({ faqs, categories }: { faqs: Faq[]; categories: readonly string[] }) {
  const [category, setCategory] = useState("all");

  if (faqs.length === 0) {
    return <EmptyState message="등록된 FAQ가 없습니다." action={{ label: "1:1 문의하기", href: "/support/inquiry" }} />;
  }

  // 정해진 분류 순서대로, 그 밖의 분류는 뒤에 붙인다.
  const extra = [...new Set(faqs.map((faq) => faq.category))].filter((name) => !categories.includes(name));
  const used = [...categories, ...extra].filter((name) => faqs.some((faq) => faq.category === name));
  const tabs = [{ id: "all", label: "전체" }, ...used.map((name) => ({ id: name, label: name }))];
  const visible = category === "all" ? faqs : faqs.filter((faq) => faq.category === category);

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-x-auto pb-1">
        <PillTabs items={tabs} activeId={category} onSelect={setCategory} variant="outline" />
      </div>

      <Accordion
        key={category}
        items={visible.map((faq) => ({
          id: faq.id,
          label: `[${faq.category}] ${faq.question}`,
          content: (
            <div className="flex flex-col gap-1 rounded-field bg-surface-soft p-5 text-[14px]/[1.7] text-ink">
              {faq.answer.split("\n").map((line, index) => (
                <p key={index}>{line || " "}</p>
              ))}
            </div>
          ),
        }))}
      />
    </div>
  );
}
