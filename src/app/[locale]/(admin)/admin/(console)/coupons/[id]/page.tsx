import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { toggleCouponActive } from "@/features/promotions/actions";
import { CouponForm } from "@/features/promotions/components/coupon-form";
import { IssueAllForm, IssueTargetedForm } from "@/features/promotions/components/coupon-issue";
import { ISSUE_TYPE_LABEL, couponExpired } from "@/features/promotions/coupon-schema";
import { ISSUED_LIST_LIMIT, getCoupon, listIssuedMembers, type IssuedRow } from "@/features/promotions/queries";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "쿠폰 상세" };

/** 쿠폰 상세 · 수정 · 발급 (ADM-PRM-001) */
export default async function AdminCouponDetailPage(props: PageProps<"/[locale]/admin/coupons/[id]">) {
  await requireAdmin("promotions");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const coupon = await getCoupon(id);
  if (!coupon) notFound();
  const issued = await listIssuedMembers(id);
  const issuable = coupon.is_active && !couponExpired(coupon);

  return (
    <>
      <AdminPageHeader
        section="프로모션"
        title={coupon.name}
        description={`${ISSUE_TYPE_LABEL[coupon.issue_type]} · 발급 ${formatWon(coupon.issued)}장 · 사용 ${formatWon(coupon.used)}장`}
        actions={
          <>
            <form action={toggleCouponActive}>
              <input type="hidden" name="id" value={coupon.id} />
              <input type="hidden" name="active" value={coupon.is_active ? "false" : "true"} />
              <Button type="submit" size="sm" tone={coupon.is_active ? "outline" : "solid"}>
                {coupon.is_active ? "사용 중지" : "다시 사용"}
              </Button>
            </form>
            <LocaleLink href="/admin/coupons" className={buttonClass({ tone: "outline", size: "sm" })}>
              목록
            </LocaleLink>
          </>
        }
      />

      <CouponForm coupon={coupon} issueTypeLocked={coupon.issued > 0} />

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">발급</h2>
        {!issuable ? (
          <p className="rounded-field bg-surface-soft px-5 py-4 text-[13px] text-muted">
            사용 중지되었거나 기간이 끝난 쿠폰은 발급할 수 없습니다.
          </p>
        ) : coupon.issue_type === "all" ? (
          <IssueAllForm couponId={coupon.id} />
        ) : coupon.issue_type === "targeted" ? (
          <IssueTargetedForm couponId={coupon.id} />
        ) : (
          <p className="rounded-field bg-surface-soft px-5 py-4 text-[13px] text-muted">
            코드 등록형입니다. 회원이 코드 <b className="text-ink">{coupon.code}</b> 를 입력하면 1장씩 발급됩니다.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">
          발급 회원{" "}
          <span className="text-[13px] font-normal text-muted">
            {coupon.issued > ISSUED_LIST_LIMIT ? `최근 ${ISSUED_LIST_LIMIT}건 / 총 ${formatWon(coupon.issued)}건` : `${formatWon(coupon.issued)}건`}
          </span>
        </h2>
        <AdminTable<IssuedRow>
          rows={issued}
          rowKey={(row) => row.id}
          empty="아직 발급된 회원이 없습니다."
          columns={[
            { key: "member", label: "회원", width: "1.4fr", render: (row) => row.memberLabel },
            { key: "issued", label: "발급일시", width: "160px", render: (row) => kstDateTime(row.issuedAt) },
            {
              key: "state",
              label: "사용",
              width: "90px",
              render: (row) =>
                row.usedAt ? <StatusBadge tone="active">사용</StatusBadge> : <StatusBadge>미사용</StatusBadge>,
            },
            { key: "usedAt", label: "사용일시", width: "160px", render: (row) => (row.usedAt ? kstDateTime(row.usedAt) : "-") },
            {
              key: "order",
              label: "사용 주문",
              width: "1.2fr",
              render: (row) =>
                row.usedOrderId ? (
                  <LocaleLink href={`/admin/orders/${row.usedOrderId}`} className="underline underline-offset-2">
                    {row.usedOrderNo ?? "주문 보기"}
                  </LocaleLink>
                ) : (
                  "-"
                ),
            },
          ]}
        />
      </section>
    </>
  );
}
