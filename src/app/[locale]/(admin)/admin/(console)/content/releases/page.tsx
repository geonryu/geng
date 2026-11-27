import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { requireAdmin } from "@/features/admin/auth";
import { moveRelease, toggleReleaseActive } from "@/features/content/actions";
import { listAdminReleases } from "@/features/content/admin-queries";
import { ContentListTable } from "@/features/content/components/admin/content-list-table";

export const metadata: Metadata = { title: "릴리즈 스트립" };

/** 릴리즈 스트립 (IA: ADM-CONT-002). 메인 배너 아래 가로형 소식 카드. */
export default async function AdminReleasesPage(props: PageProps<"/[locale]/admin/content/releases">) {
  await requireAdmin("content");
  const sp = await props.searchParams;
  const { rows, error } = await listAdminReleases();
  const live = rows.filter((row) => row.is_active).length;

  return (
    <>
      <AdminPageHeader
        section="콘텐츠"
        title="릴리즈 스트립"
        description="메인 배너 바로 아래 소식 카드입니다. PC 는 4장이 한 줄로 보입니다."
        actions={
          <LocaleLink href="/admin/content/releases/new" className={buttonClass({ size: "sm" })}>
            새 카드
          </LocaleLink>
        }
      />

      {sp.created === "1" && (
        <p className="rounded-field border border-line bg-surface-soft px-4 py-3 text-[13px] text-ink">카드를 만들었습니다.</p>
      )}
      {error && <p className="rounded-field border border-sale px-4 py-3 text-[13px] text-sale">목록을 불러오지 못했습니다: {error}</p>}

      <ContentListTable
        rows={rows.map((row) => ({ ...row, name: row.title, detail: row.label }))}
        editBase="/admin/content/releases"
        onToggle={toggleReleaseActive}
        onMove={moveRelease}
        empty="카드가 없습니다. 지금은 기본 시안 카드가 보입니다."
      />

      <NoticeBox
        title="노출 규칙"
        items={[
          `노출이 켜진 카드 ${live}장. 켜져 있고 노출 기간 안에 있는 카드만 스토어에 보입니다.`,
          "보이는 카드가 하나도 없으면 기본 시안 카드가 대신 보입니다.",
          "이미지는 올릴 때 긴 변 2400px 로 자동으로 줄여 저장됩니다.",
        ]}
      />
    </>
  );
}
