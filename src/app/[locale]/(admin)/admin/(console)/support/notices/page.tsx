import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { deleteNotice, toggleNotice } from "@/features/support/admin/actions";
import { NoticeForm } from "@/features/support/admin/components/notice-form";
import { listAdminNotices, type AdminNotice } from "@/features/support/admin/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "공지사항" };

/** 공지사항 (IA: ADM-CS-002). 위는 작성 · 수정 폼, 아래는 목록. 목록에서 바로 게시 · 고정을 바꾼다. */
export default async function AdminNoticesPage(props: PageProps<"/[locale]/admin/support/notices">) {
  await requireAdmin("support");
  const sp = await props.searchParams;
  const notices = await listAdminNotices();
  const editing = typeof sp.edit === "string" ? notices.find((notice) => notice.id === sp.edit) : undefined;

  return (
    <>
      <AdminPageHeader section="고객센터" title="공지사항" description="게시한 공지는 스토어 고객센터 > 공지사항에 나옵니다. 상단 고정은 쪽과 상관없이 맨 위에 보입니다." />

      <NoticeForm key={editing?.id ?? "new"} notice={editing} />

      <AdminTable<AdminNotice>
        rows={notices}
        rowKey={(row) => row.id}
        empty="등록된 공지가 없습니다."
        columns={[
          {
            key: "title",
            label: "제목",
            width: "1fr",
            render: (row) => (
              <LocaleLink href={`/admin/support/notices?edit=${row.id}`} className="hover:underline">
                {row.isPinned && <span className="mr-2 font-bold">[고정]</span>}
                {row.title}
              </LocaleLink>
            ),
          },
          {
            key: "status",
            label: "상태",
            width: "90px",
            render: (row) =>
              row.isPublished ? <StatusBadge tone="active">게시중</StatusBadge> : <StatusBadge tone="disabled">미게시</StatusBadge>,
          },
          { key: "published", label: "게시일", width: "150px", render: (row) => (row.publishedAt ? kstDateTime(row.publishedAt) : "-") },
          { key: "updated", label: "수정일", width: "150px", render: (row) => kstDateTime(row.updatedAt) },
          {
            key: "actions",
            label: "",
            width: "250px",
            align: "end",
            render: (row) => (
              <span className="flex items-center gap-2">
                <ToggleButton id={row.id} field="is_published" value={!row.isPublished} label={row.isPublished ? "내리기" : "게시"} />
                <ToggleButton id={row.id} field="is_pinned" value={!row.isPinned} label={row.isPinned ? "고정 해제" : "고정"} />
                <form action={deleteNotice}>
                  <input type="hidden" name="id" value={row.id} />
                  <button type="submit" className={buttonClass({ tone: "outline", size: "sm", className: "text-sale" })}>
                    삭제
                  </button>
                </form>
              </span>
            ),
          },
        ]}
      />
    </>
  );
}

function ToggleButton({ id, field, value, label }: { id: string; field: string; value: boolean; label: string }) {
  return (
    <form action={toggleNotice}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="value" value={String(value)} />
      <button type="submit" className={buttonClass({ tone: "outline", size: "sm" })}>
        {label}
      </button>
    </form>
  );
}
