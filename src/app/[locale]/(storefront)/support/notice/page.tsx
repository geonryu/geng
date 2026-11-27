import type { Metadata } from "next";

import { EmptyState } from "@/components/ui/empty-state";
import { LocaleLink } from "@/components/ui/locale-link";
import { LinkPagination } from "@/features/support/components/link-pagination";
import { SupportShell } from "@/features/support/components/support-shell";
import { listNotices, NOTICE_PAGE_SIZE } from "@/features/support/queries";
import { dotDate, type NoticeSummary } from "@/features/support/types";

export const metadata: Metadata = {
  title: "공지사항 | Gen.G Online Store",
};

/** 공지사항 목록 — **Figma 시안 없음**. 고정 공지가 쪽과 상관없이 맨 위에 온다. */
export default async function NoticeListPage(props: PageProps<"/[locale]/support/notice">) {
  const sp = await props.searchParams;
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);
  const { pinned, items, total } = await listNotices(page);
  const pageCount = Math.max(1, Math.ceil(total / NOTICE_PAGE_SIZE));

  return (
    <SupportShell active="/support/notice">
      {pinned.length + items.length === 0 ? (
        <EmptyState message="등록된 공지사항이 없습니다." />
      ) : (
        <ul className="flex flex-col border-t border-ink">
          {pinned.map((notice) => (
            <NoticeRow key={notice.id} notice={notice} />
          ))}
          {items.map((notice, index) => (
            <NoticeRow key={notice.id} notice={notice} no={total - (page - 1) * NOTICE_PAGE_SIZE - index} />
          ))}
        </ul>
      )}

      <LinkPagination page={page} pageCount={pageCount} basePath="/support/notice" />
    </SupportShell>
  );
}

function NoticeRow({ notice, no }: { notice: NoticeSummary; no?: number }) {
  return (
    <li className={notice.isPinned ? "border-b border-line bg-surface-soft" : "border-b border-line"}>
      <LocaleLink
        href={`/support/notice/${notice.id}`}
        className="flex items-center gap-4 px-5 py-4 text-[14px] text-ink hover:underline"
      >
        <span className="w-12 shrink-0 text-center text-[13px] text-muted">
          {notice.isPinned ? <span className="font-bold text-ink">공지</span> : no}
        </span>
        <span className={notice.isPinned ? "min-w-0 flex-1 truncate font-bold" : "min-w-0 flex-1 truncate"}>
          {notice.title}
        </span>
        <span className="shrink-0 text-[13px] text-muted">{dotDate(notice.publishedAt ?? notice.createdAt)}</span>
      </LocaleLink>
    </li>
  );
}
