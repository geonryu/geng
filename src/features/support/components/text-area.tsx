import { cn } from "@/lib/utils/cn";

/**
 * 여러 줄 입력 — BoxField(node 277:7893)와 같은 테두리 · 라운드 · 글자 크기를 쓴다.
 * 가이드에 textarea 시안이 없어 BoxField 의 토큰만 그대로 옮겼다.
 */
export function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-[160px] w-full resize-y rounded-field border border-line bg-white px-5 py-[14px]",
        "text-[14px]/[1.6] text-ink placeholder:text-muted focus:border-ink focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
