import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { PageLinks } from "@/components/ui/page-links";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { DISCOUNT_TYPE_LABEL, ISSUE_TYPE_LABEL, couponExpired, couponPeriod, discountText } from "@/features/promotions/coupon-schema";
import { COUPONS_PAGE_SIZE, listCoupons, type CouponWithCounts } from "@/features/promotions/queries";
import { localePath } from "@/i18n/server";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "쿠폰" };

/** 쿠폰 목록 (IA: ADM-PRM-001). 쿠폰 할인은 주문 생성(create_order) 시 DB 가 계산한다. */
export default async function AdminCouponsPage(props: PageProps<"/[locale]/admin/coupons">) {
  await requireAdmin("promotions");
  const sp = await props.searchParams;
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : "") || 1);
  const [{ rows, total, error }, basePath] = await Promise.all([listCoupons(page), localePath("/admin/coupons")]);

  return (
    <>
      <AdminPageHeader
        section="프로모션"
        title="쿠폰"
        description="국내샵 회원 쿠폰입니다. 주문 1건에 1장, 상품금액 기준으로 할인합니다."
        actions={
          <LocaleLink href="/admin/coupons/new" className={buttonClass({ size: "sm" })}>
            쿠폰 등록
          </LocaleLink>
        }
      />

      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-muted">
          {error ? <span className="text-sale">조회 실패: {error}</span> : <>총 <b className="text-ink">{formatWon(total)}</b>개</>}
        </p>
        <AdminTable<CouponWithCounts>
          rows={rows}
          rowKey={(row) => row.id}
          rowHref={(row) => `${basePath}/${row.id}`}
          empty="등록된 쿠폰이 없습니다."
          columns={[
            { key: "name", label: "쿠폰명", width: "1.6fr", render: (row) => row.name },
            {
              key: "discount",
              label: "할인",
              width: "1.2fr",
              render: (row) => `${DISCOUNT_TYPE_LABEL[row.discount_type]} ${discountText(row)}`,
            },
            {
              key: "min",
              label: "최소 주문",
              width: "100px",
              align: "end",
              render: (row) => (row.min_order_amount > 0 ? `${formatWon(row.min_order_amount)}원` : "-"),
            },
            { key: "period", label: "기간", width: "1.8fr", render: (row) => couponPeriod(row) },
            { key: "issue", label: "발급", width: "90px", render: (row) => ISSUE_TYPE_LABEL[row.issue_type] },
            { key: "code", label: "코드", width: "110px", render: (row) => row.code ?? "-" },
            {
              key: "counts",
              label: "발급 / 사용",
              width: "100px",
              align: "end",
              render: (row) => `${formatWon(row.issued)} / ${formatWon(row.used)}`,
            },
            {
              key: "active",
              label: "상태",
              width: "90px",
              render: (row) =>
                !row.is_active ? (
                  <StatusBadge tone="disabled">중지</StatusBadge>
                ) : couponExpired(row) ? (
                  <StatusBadge tone="disabled">기간 종료</StatusBadge>
                ) : (
                  <StatusBadge tone="active">사용 중</StatusBadge>
                ),
            },
          ]}
        />
        <PageLinks basePath={basePath} params={{}} page={page} pageCount={Math.ceil(total / COUPONS_PAGE_SIZE)} />
      </div>
    </>
  );
}
