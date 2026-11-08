"use client";

import { useState } from "react";

import { ChevronToggleIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils/cn";

/**
 * 안내 아코디언 — 컴포넌트 가이드 / Guideline : Accordion (node 349:18200)
 * 63px 높이의 행에 18px 라벨과 셰브런을 양 끝으로 두고(좌우 20px), 행마다 아래 테두리를 둔다.
 * 시안에는 닫힌 상태만 있어, 열린 상태는 같은 좌우 여백으로 이어 붙였다.
 */
export type AccordionItem = {
  id: string;
  label: string;
  content: React.ReactNode;
};

export function Accordion({
  items,
  defaultOpenId,
  className,
}: {
  items: AccordionItem[];
  defaultOpenId?: string;
  className?: string;
}) {
  const [openId, setOpenId] = useState<string | undefined>(defaultOpenId);

  return (
    <div className={cn("flex w-full flex-col border-t border-line", className)}>
      {items.map((item) => {
        const open = item.id === openId;
        return (
          <div key={item.id} className="border-b border-line">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`accordion-panel-${item.id}`}
              onClick={() => setOpenId(open ? undefined : item.id)}
              className="flex h-[63px] w-full items-center justify-between px-5 text-left text-[16px] text-ink sm:text-[18px]"
            >
              <span>{item.label}</span>
              <ChevronToggleIcon
                direction={open ? "up" : "down"}
                className="text-ink"
              />
            </button>
            <div
              id={`accordion-panel-${item.id}`}
              hidden={!open}
              className="px-5 pb-6 text-[14px] text-muted"
            >
              {item.content}
            </div>
          </div>
        );
      })}
    </div>
  );
}
