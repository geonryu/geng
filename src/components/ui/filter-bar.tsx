import { cn } from "@/lib/utils/cn";

/**
 * 목록 필터 — 어드민 목록 화면 상단. line 테두리 · 5px 라운드 · 20px 패딩 안에
 * Combo Box(SelectField) · Outline_Textfield(BoxField) · Box Button 을 한 줄로 두고,
 * 좁으면 줄바꿈한다. 내부 입력 컴포넌트는 기존 ui 를 그대로 넘긴다.
 *
 * GET form 으로 감싸 필터 값이 URL 검색 파라미터가 되게 한다 (Server Component 에서 읽음).
 */
export function FilterBar({
  className,
  children,
  ...props
}: React.ComponentProps<"form">) {
  return (
    <form
      method="get"
      role="search"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-field border border-line bg-white p-5",
        className,
      )}
      {...props}
    >
      {children}
    </form>
  );
}
