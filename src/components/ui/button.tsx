import { cn } from "@/lib/utils/cn";

/**
 * Box Button — 컴포넌트 가이드 / Guideline : Buttons (node 349:19260)
 * 가이드는 임의의 스타일 추가를 금지한다. 아래 조합 밖의 버튼을 만들지 않는다.
 *
 * tone   solid          Primary/Solid      — enabled (node 349:8841, 349:8845)
 *        outline        Secondary/Outline  — #666 테두리 (node 349:8837, 349:8816)
 *        outline-strong Primary/Outline    — #151515 테두리 (node 349:8839)
 *        muted          Disabled           — #f6f6f6 배경 (node 349:8821, 349:8843)
 * size   sm 30px/14px — 표·목록 안의 보조 동작, 좌우 8 (Small)
 *        md 45px/14px medium — 페이지 하단 주요 동작 (Medium)
 *        lg 45px/16px bold — 폼 제출 (Large)
 * 오른쪽 아이콘(Optional)은 children 으로 넘긴다. gap 은 가이드의 4px.
 */
export type ButtonTone = "solid" | "outline" | "outline-strong" | "muted";
export type ButtonSize = "sm" | "md" | "lg";

const TONE: Record<ButtonTone, string> = {
  solid: "bg-ink text-white",
  outline: "border border-muted bg-white text-muted",
  "outline-strong": "border border-ink bg-white text-ink",
  muted: "bg-surface-soft text-muted",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-[30px] gap-1 px-2 text-[14px]",
  md: "h-[45px] px-4 text-[14px] font-medium",
  lg: "h-[45px] px-4 text-[16px] font-bold",
};

export function buttonClass({
  tone = "solid",
  size = "md",
  fullWidth = false,
  className,
}: {
  tone?: ButtonTone;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}) {
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-field whitespace-nowrap",
    "transition-opacity hover:opacity-80 disabled:pointer-events-none disabled:opacity-60",
    TONE[tone],
    SIZE[size],
    fullWidth && "w-full",
    className,
  );
}

export function Button({
  tone,
  size,
  fullWidth,
  className,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & {
  tone?: ButtonTone;
  size?: ButtonSize;
  fullWidth?: boolean;
}) {
  return (
    <button
      type={type}
      className={buttonClass({ tone, size, fullWidth, className })}
      {...props}
    />
  );
}

/**
 * Text Button(더보기) — 컴포넌트 가이드 / Guideline : Accordion (node 349:9163)
 * 50px · line 테두리 · 14px muted. 접힌 콘텐츠를 펼치는 보조 동작에만 쓴다.
 */
export function moreButtonClass(className?: string) {
  return cn(
    "flex h-[50px] w-full max-w-[450px] items-center justify-center gap-[3px]",
    "rounded-field border border-line bg-white text-[14px] text-muted",
    className,
  );
}
