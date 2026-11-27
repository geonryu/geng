import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { requireAdmin } from "@/features/admin/auth";
import { CouponForm } from "@/features/promotions/components/coupon-form";

export const metadata: Metadata = { title: "쿠폰 등록" };

/** 쿠폰 등록 (ADM-PRM-001). 등록 후 상세에서 발급한다. */
export default async function AdminCouponNewPage() {
  await requireAdmin("promotions");
  return (
    <>
      <AdminPageHeader
        section="프로모션"
        title="쿠폰 등록"
        description="전체 발급·지정 발급은 등록 후 상세 화면에서 발급합니다. 코드 등록형은 회원이 마이페이지에서 코드를 입력해 받습니다."
        actions={
          <LocaleLink href="/admin/coupons" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />
      <CouponForm />
    </>
  );
}
