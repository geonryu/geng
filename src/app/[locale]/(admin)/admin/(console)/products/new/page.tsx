import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { requireAdmin } from "@/features/admin/auth";
import { ProductForm } from "@/features/products/admin/components/product-form";

export const metadata: Metadata = { title: "상품 등록" };

/** 상품 등록 (IA: ADM-PRD-002 · REQ004-01 표준 템플릿). 저장하면 수정 화면으로 넘어간다. */
export default async function AdminProductNewPage() {
  await requireAdmin("products");
  // 이미지가 상품 id 경로로 올라가고, 저장 재시도가 중복 상품을 만들지 않도록 id 를 미리 정한다
  const newId = crypto.randomUUID();

  return (
    <>
      <AdminPageHeader
        section="상품 · 예약"
        title="상품 등록"
        description="처음에는 임시저장 상태로 두고, 내용을 확인한 뒤 진열·판매로 바꾸거나 예약 캘린더로 오픈 시각을 정하세요."
        actions={
          <LocaleLink href="/admin/products" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />
      <ProductForm newId={newId} />
    </>
  );
}
