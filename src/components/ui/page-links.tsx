import Link from "next/link";

import { cn } from "@/lib/utils/cn";

/**
 * 서버 렌더 목록용 쪽 이동. 현재 검색 조건(searchParams)을 유지한 채 page 만 바꾼다.
 * (스토어프론트 Pagination 은 클라이언트 상태용이라 따로 둔다.)
 */
export function PageLinks({
  basePath,
  params,
  page,
  pageCount,
  className,
}: {
  basePath: string;
  params: Record<string, string>;
  page: number;
  pageCount: number;
  className?: string;
}) {
  if (pageCount <= 1) return null;

  const href = (target: number) => {
    const search = new URLSearchParams({ ...params, page: String(target) });
    return `${basePath}?${search.toString()}`;
  };
  const link = "flex h-[30px] items-center rounded-field border border-line px-3 text-[13px]";

  return (
    <nav aria-label="쪽 이동" className={cn("flex items-center justify-center gap-3", className)}>
      {page > 1 ? (
        <Link href={href(page - 1)} className={cn(link, "text-ink hover:border-ink")}>
          이전
        </Link>
      ) : (
        <span className={cn(link, "text-muted/50")}>이전</span>
      )}
      <span className="text-[13px] text-muted">
        <span className="font-bold text-ink">{page}</span> / {pageCount}
      </span>
      {page < pageCount ? (
        <Link href={href(page + 1)} className={cn(link, "text-ink hover:border-ink")}>
          다음
        </Link>
      ) : (
        <span className={cn(link, "text-muted/50")}>다음</span>
      )}
    </nav>
  );
}
