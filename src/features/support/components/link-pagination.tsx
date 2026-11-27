import { LocaleLink } from "@/components/ui/locale-link";
import { cn } from "@/lib/utils/cn";

/**
 * 쪽 이동(링크형) — Pagination(node 277:6909)의 번호 위계를 서버 렌더 링크로 옮겼다.
 * 현재 쪽은 ink, 나머지는 control.
 */
export function LinkPagination({
  page,
  pageCount,
  basePath,
  className,
}: {
  page: number;
  pageCount: number;
  /** "?page=" 를 붙일 논리 경로 */
  basePath: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  const hrefFor = (value: number) => (value === 1 ? basePath : `${basePath}?page=${value}`);

  return (
    <nav aria-label="페이지" className={cn("flex items-center justify-center gap-4 text-[16px] font-bold", className)}>
      {page > 1 && (
        <LocaleLink href={hrefFor(page - 1)} aria-label="이전 페이지" className="text-ink">
          ‹
        </LocaleLink>
      )}
      {Array.from({ length: pageCount }, (_, index) => index + 1).map((value) => (
        <LocaleLink
          key={value}
          href={hrefFor(value)}
          aria-current={value === page ? "page" : undefined}
          className={value === page ? "text-ink" : "text-control"}
        >
          {value}
        </LocaleLink>
      ))}
      {page < pageCount && (
        <LocaleLink href={hrefFor(page + 1)} aria-label="다음 페이지" className="text-ink">
          ›
        </LocaleLink>
      )}
    </nav>
  );
}
