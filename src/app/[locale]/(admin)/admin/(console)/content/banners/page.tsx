import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { requireAdmin } from "@/features/admin/auth";
import { moveBanner, toggleBannerActive } from "@/features/content/actions";
import { listAdminBanners, type AdminBannerRow } from "@/features/content/admin-queries";
import { ContentListTable, type ContentListRow } from "@/features/content/components/admin/content-list-table";

export const metadata: Metadata = { title: "배너" };

const SLOTS = [
  { id: "main", title: "메인 배너", hint: "메인 맨 위 슬라이드. 활성 배너가 하나도 없으면 기본 시안 배너가 보입니다.", thumb: "aspect-[369/400]" },
  { id: "sub", title: "서브 배너", hint: "Most Popular 아래 두 장짜리 카드. 카드 아래에 연결한 상품이 붙습니다.", thumb: "aspect-[562/336]" },
] as const;

function toRow(banner: AdminBannerRow): ContentListRow {
  return {
    ...banner,
    name: banner.title_lines.join(" ") || "(제목 없음)",
    detail: banner.subtitle ?? undefined,
  };
}

/** 배너 관리 (IA: ADM-CONT-001 · REQ002-01). FTP 업로드 · 수동 매핑 대신 여기서 바꾼다. */
export default async function AdminBannersPage() {
  await requireAdmin("content");
  const { rows, error } = await listAdminBanners();

  return (
    <>
      <AdminPageHeader
        section="콘텐츠"
        title="배너"
        description="메인 · 서브 배너를 올리고 순서와 노출 기간을 정합니다. 저장하면 스토어 메인에 바로 반영됩니다."
        actions={
          <LocaleLink href="/admin/content/banners/new" className={buttonClass({ size: "sm" })}>
            새 배너
          </LocaleLink>
        }
      />

      {error && <p className="rounded-field border border-sale px-4 py-3 text-[13px] text-sale">배너를 불러오지 못했습니다: {error}</p>}

      {SLOTS.map((slot) => (
        <section key={slot.id} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] font-bold text-ink">{slot.title}</h2>
              <p className="text-[13px] text-muted">{slot.hint}</p>
            </div>
            <LocaleLink
              href={`/admin/content/banners/new?slot=${slot.id}`}
              className={buttonClass({ tone: "outline-strong", size: "sm" })}
            >
              {slot.title} 추가
            </LocaleLink>
          </div>
          <ContentListTable
            rows={rows.filter((row) => row.slot === slot.id).map(toRow)}
            editBase="/admin/content/banners"
            onToggle={toggleBannerActive}
            onMove={moveBanner}
            empty={`${slot.title}가 없습니다.`}
            thumbClass={slot.thumb}
          />
        </section>
      ))}

      <NoticeBox
        title="노출 규칙"
        items={[
          "스토어에는 ‘노출’이 켜져 있고 노출 기간 안에 있는 배너만 보입니다. 기간을 비우면 제한이 없습니다.",
          "정해진 시각에 배너를 켜거나 내리려면 예약 캘린더(/admin/schedules)에 등록하세요. 5분마다 노출 여부를 바꿉니다.",
          "이미지는 올릴 때 긴 변 2400px 로 자동으로 줄여 저장됩니다.",
        ]}
      />
    </>
  );
}
