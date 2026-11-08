import Link from "next/link";

import { cn } from "@/lib/utils/cn";

/**
 * 어드민 목록 표. 스토어프론트 DataTable(ink 머리글)보다 촘촘하게:
 * 머리글은 surface-soft 바탕에 13px muted, 본문은 14px · 48px 줄 · line 구분선.
 * href 를 주면 줄 전체가 상세로 가는 링크가 된다 (첫 칸에 실제 링크, 나머지는 클릭 위임).
 */
export type AdminColumn<T> = {
  key: string;
  label: string;
  /** CSS grid 열 폭 — "1fr", "120px" 등 */
  width?: string;
  align?: "start" | "end" | "center";
  render: (row: T) => React.ReactNode;
};

export function AdminTable<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  empty,
  className,
}: {
  columns: AdminColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowHref?: (row: T) => string;
  empty?: React.ReactNode;
  className?: string;
}) {
  const template = columns.map((column) => column.width ?? "1fr").join(" ");
  const align = (value?: string) =>
    value === "end" ? "justify-end text-right" : value === "center" ? "justify-center text-center" : "justify-start";

  return (
    <div className={cn("w-full overflow-x-auto rounded-field border border-line", className)}>
      <div role="table" className="min-w-[760px]">
        <div
          role="row"
          className="grid h-10 items-center gap-4 border-b border-line bg-surface-soft px-4 text-[13px] text-muted"
          style={{ gridTemplateColumns: template }}
        >
          {columns.map((column) => (
            <span key={column.key} role="columnheader" className={cn("flex", align(column.align))}>
              {column.label}
            </span>
          ))}
        </div>

        {rows.length === 0 && (
          <div className="px-4 py-12 text-center text-[14px] text-muted">{empty ?? "표시할 항목이 없습니다."}</div>
        )}

        {rows.map((row) => {
          const href = rowHref?.(row);
          return (
            <div
              key={rowKey(row)}
              role="row"
              className={cn(
                "relative grid min-h-12 items-center gap-4 border-b border-line px-4 py-2 text-[14px] text-ink last:border-b-0",
                href && "hover:bg-surface-soft",
              )}
              style={{ gridTemplateColumns: template }}
            >
              {columns.map((column, index) => (
                <span key={column.key} role="cell" className={cn("flex min-w-0 items-center", align(column.align))}>
                  {href && index === 0 ? (
                    <Link href={href} className="truncate after:absolute after:inset-0">
                      {column.render(row)}
                    </Link>
                  ) : (
                    <span className="relative truncate">{column.render(row)}</span>
                  )}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
