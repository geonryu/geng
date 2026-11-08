import { cn } from "@/lib/utils/cn";

/**
 * 상태 배지 — 어드민 전용. Figma 컴포넌트 가이드에 어드민 시안이 없어
 * 가이드 토큰(ink · muted · line · surface-soft · sale)만으로 구성했다.
 * 상태 색을 새로 만들지 않는다: 주의가 필요한 상태만 sale 색을 쓴다.
 *
 * tone  neutral   대기·예약 (surface-soft / muted)
 *       active    진행·게시중 (ink / white)
 *       attention 실패·지연 (sale 테두리·글자)
 *       disabled  종료·비활성 (line 테두리 / muted)
 */
export type StatusTone = "neutral" | "active" | "attention" | "disabled";

const TONE: Record<StatusTone, string> = {
  neutral: "bg-surface-soft text-muted",
  active: "bg-ink text-white",
  attention: "border border-sale bg-white text-sale",
  disabled: "border border-line bg-white text-muted",
};

export function StatusBadge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: StatusTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-pill px-[10px] text-[12px] font-medium whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
