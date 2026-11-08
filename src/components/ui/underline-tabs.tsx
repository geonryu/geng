"use client";

import { cn } from "@/lib/utils/cn";

/**
 * Text Tab — 컴포넌트 가이드 / Guideline : Tab (node 349:18433)
 * 컨텐츠 영역에 쓰는 5개 이하의 탭. 45px 높이로 칸을 균등 분할하고,
 * 활성 항목의 라벨 폭만큼만 밑줄을 긋는다. 라벨 18px, 뒤에 14px 수치가 붙을 수 있다.
 * 탭 줄 전체 아래에는 별도의 line 구분선(node 277:8593)이 깔린다.
 */
export type UnderlineTabItem = {
  id: string;
  label: string;
  /** 상품후기 "2" 처럼 라벨 뒤에 붙는 개수 */
  count?: number;
};

export function UnderlineTabs({
  items,
  activeId,
  onSelect,
  className,
}: {
  items: UnderlineTabItem[];
  activeId: string;
  onSelect?: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn("flex w-full items-stretch border-b border-line", className)}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={onSelect ? () => onSelect(item.id) : undefined}
            className="flex h-[45px] flex-1 items-center justify-center"
          >
            <span
              className={cn(
                "flex items-baseline gap-[2px] border-b pb-3 text-[16px] sm:text-[18px]",
                active
                  ? "border-ink font-bold text-ink"
                  : "border-transparent text-muted",
              )}
            >
              {item.label}
              {item.count !== undefined && (
                <span className="text-[14px] font-normal">{item.count}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
