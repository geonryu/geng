import { cn } from "@/lib/utils/cn";

/**
 * 지표 카드 — 어드민 대시보드. StatCard(마이페이지, node 277:6450)와 같은
 * surface-soft 배경 · 5px 라운드를 쓰되, 아이콘 없이 숫자를 크게 보여준다.
 *
 * value 가 없으면 "—" 를 표시한다. 데이터가 연결되기 전에 0 을 보여주면
 * 실제로 0건인 것처럼 읽히기 때문이다.
 */
export function KpiCard({
  label,
  value,
  unit,
  supporting,
  attention = false,
  className,
}: {
  label: string;
  value?: string;
  unit?: string;
  supporting?: string;
  /** 임계치를 넘었을 때 보조 문구를 sale 색으로 */
  attention?: boolean;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "flex min-h-[100px] flex-col gap-2 rounded-field bg-surface-soft p-5",
        className,
      )}
    >
      <h3 className="text-[14px] text-muted">{label}</h3>
      <p className="flex items-baseline gap-[2px] text-ink">
        <span className="text-[24px] font-bold">{value ?? "—"}</span>
        {value !== undefined && unit && <span className="text-[14px]">{unit}</span>}
      </p>
      {supporting && (
        <p className={cn("text-[12px]", attention ? "text-sale" : "text-muted")}>
          {supporting}
        </p>
      )}
    </article>
  );
}
