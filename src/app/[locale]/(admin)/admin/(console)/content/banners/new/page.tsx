import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { requireAdmin } from "@/features/admin/auth";
import { BannerForm } from "@/features/content/components/admin/banner-form";

export const metadata: Metadata = { title: "새 배너" };

/** 배너 등록 (ADM-CONT-001). 서브 배너의 상품 연결은 저장 뒤 수정 화면에서 한다. */
export default async function AdminBannerNewPage(props: PageProps<"/[locale]/admin/content/banners/new">) {
  await requireAdmin("content");
  const sp = await props.searchParams;
  const slot = sp.slot === "sub" ? "sub" : "main";

  return (
    <>
      <AdminPageHeader
        section="콘텐츠 · 배너"
        title="새 배너"
        description="서브 배너에 상품을 붙이려면 먼저 저장하세요. 저장하면 수정 화면으로 넘어갑니다."
        actions={
          <LocaleLink href="/admin/content/banners" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />
      <BannerForm defaultSlot={slot} />
    </>
  );
}
