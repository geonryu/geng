import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { ClaimRefundForm, ClaimStatusForm } from "@/features/claims/components/claim-actions";
import {
  CLAIM_REASON_LABEL,
  CLAIM_TYPE_LABEL,
  claimStatusLabel,
  claimStatusTone,
  maskAccount,
} from "@/features/claims/labels";
import { getClaim, type ClaimDetail } from "@/features/claims/queries";
import { ORDER_STATUS_LABEL, isOrderStatus } from "@/features/orders/state";
import { bankName } from "@/features/payments/banks";
import { quoteClaimRefund, type ClaimRefundQuote } from "@/features/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "교환/반품 상세" };

type Item = ClaimDetail["claim_items"][number];

const won = (value: number | null) => (value === null ? "-" : `${formatWon(value)}원`);

function Grid({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-field border border-line bg-line md:grid-cols-4">
      {rows.map(([key, value]) => (
        <div key={key} className="flex flex-col gap-1 bg-white px-5 py-4">
          <dt className="text-[12px] text-muted">{key}</dt>
          <dd className="text-[14px] text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function quoteRows(quote: ClaimRefundQuote): [string, React.ReactNode][] {
  return [
    ["반품 상품금액", won(quote.itemsAmount)],
    ["쿠폰 할인 안분", `− ${won(quote.couponShare)}`],
    ["배송비 차감", `− ${won(quote.shippingDeduction)}`],
    ["결제수단 환불액", <b key="cash">{won(quote.cashAmount)}</b>],
    ["적립금 복원", won(quote.pointsRestore)],
    ["구매적립 회수", won(quote.pointsRevoke)],
    [
      "회수 부족분",
      quote.revokeShortage > 0 ? (
        <span key="short" className="text-sale">
          {won(quote.revokeShortage)} (결제수단 환불에서 차감)
        </span>
      ) : (
        won(0)
      ),
    ],
  ];
}

/**
 * 교환/반품 상세 (IA: ADM-CLM-002).
 * 버튼은 set_claim_status() 전이표가 허용하는 것만 보인다 (최종 판단은 DB).
 * 반품 환불액은 quote_claim_refund() 견적 그대로 보여주고, 실행은 refundClaim() 이 한다.
 */
export default async function AdminClaimDetailPage(props: PageProps<"/[locale]/admin/claims/[id]">) {
  await requireAdmin("orders");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const found = await getClaim(id);
  if (!found) notFound();
  const { claim, member } = found;
  const order = claim.order;
  const payment = [...(order?.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const isReturn = claim.claim_type === "return";

  let quote: ClaimRefundQuote | null = null;
  let quoteError: string | null = null;
  if (isReturn && claim.status === "collected") {
    try {
      quote = await quoteClaimRefund(createAdminClient(), claim.id);
    } catch (error) {
      quoteError = error instanceof Error ? error.message : String(error);
    }
  }

  const virtualAccount = payment?.method === "가상계좌";
  const missingAccount =
    virtualAccount && quote && quote.cashAmount > 0 && !(claim.refund_bank && claim.refund_account_number && claim.refund_holder_name)
      ? "가상계좌 결제 건인데 환불 계좌가 없습니다. 회원에게 계좌를 다시 받아야 합니다."
      : undefined;

  return (
    <>
      <AdminPageHeader
        section="주문"
        title={`${CLAIM_TYPE_LABEL[claim.claim_type] ?? claim.claim_type} · ${order?.order_no ?? "-"}`}
        actions={
          <>
            {order && (
              <LocaleLink href={`/admin/orders/${order.id}`} className={buttonClass({ tone: "outline", size: "sm" })}>
                주문 보기
              </LocaleLink>
            )}
            <LocaleLink href="/admin/claims" className={buttonClass({ tone: "outline", size: "sm" })}>
              목록
            </LocaleLink>
          </>
        }
      />

      <Grid
        rows={[
          ["상태", <StatusBadge key="s" tone={claimStatusTone(claim.status)}>{claimStatusLabel(claim.status)}</StatusBadge>],
          ["유형", CLAIM_TYPE_LABEL[claim.claim_type] ?? claim.claim_type],
          ["사유", CLAIM_REASON_LABEL[claim.reason_type] ?? claim.reason_type],
          ["회원", member ? `${member.name} (${member.login_id})` : "-"],
          ["접수일시", kstDateTime(claim.created_at)],
          ["승인일시", claim.approved_at ? kstDateTime(claim.approved_at) : "-"],
          ["회수일시", claim.collected_at ? kstDateTime(claim.collected_at) : "-"],
          ["완료일시", claim.completed_at ? kstDateTime(claim.completed_at) : "-"],
        ]}
      />

      <section className="flex flex-col gap-2 rounded-field border border-line px-5 py-4 text-[14px] text-ink">
        <h2 className="text-[16px] font-bold">사유 상세</h2>
        <p className="whitespace-pre-wrap">{claim.reason_detail ?? "입력한 내용이 없습니다."}</p>
        {claim.admin_note && <p className="text-muted">관리자 메모: {claim.admin_note}</p>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">신청 상품</h2>
        <AdminTable<Item>
          rows={claim.claim_items}
          rowKey={(item) => item.order_item_id}
          columns={[
            { key: "name", label: "상품명", width: "2fr", render: (item) => item.order_item?.product_name ?? "-" },
            { key: "option", label: "옵션", render: (item) => item.order_item?.option_label ?? "-" },
            {
              key: "qty",
              label: "신청 / 주문 수량",
              width: "130px",
              align: "end",
              render: (item) => `${item.quantity} / ${item.order_item?.quantity ?? "-"}`,
            },
            { key: "unit", label: "판매가", width: "120px", align: "end", render: (item) => won(item.order_item?.unit_price ?? null) },
            {
              key: "sum",
              label: "신청 금액",
              width: "120px",
              align: "end",
              render: (item) => won(item.order_item ? item.order_item.unit_price * item.quantity : null),
            },
          ]}
        />
      </section>

      {order && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">주문 결제</h2>
          <Grid
            rows={[
              ["주문상태", isOrderStatus(order.status) ? ORDER_STATUS_LABEL[order.status] : order.status],
              ["상품금액", won(order.items_amount)],
              ["배송비", won(order.shipping_amount)],
              ["쿠폰 할인", won(order.coupon_discount)],
              ["적립금 사용", won(order.points_used)],
              ["결제금액", won(order.total_amount)],
              ["결제수단", payment?.method ?? "-"],
              ["취소된 금액", payment ? `${won(payment.canceled_amount)} / 승인 ${won(payment.approved_amount)}` : "-"],
            ]}
          />
        </section>
      )}

      {isReturn && (claim.refund_bank || claim.refund_account_number) && (
        <section className="flex flex-col gap-2 rounded-field border border-line px-5 py-4 text-[14px] text-ink">
          <h2 className="text-[16px] font-bold">환불 계좌 (가상계좌 결제)</h2>
          <p>
            {claim.refund_bank ? bankName(claim.refund_bank) : "-"} · {maskAccount(claim.refund_account_number)} ·{" "}
            {claim.refund_holder_name ?? "-"}
          </p>
          <p className="text-[13px] text-muted">환불이 끝나거나 거절되면 계좌 정보는 지워집니다.</p>
        </section>
      )}

      {claim.status === "completed" && isReturn && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">환불 내역</h2>
          <Grid
            rows={[
              ["반품 상품금액", won(claim.refund_items_amount)],
              ["쿠폰 할인 안분", won(claim.refund_coupon_share)],
              ["배송비 차감", won(claim.refund_shipping_deduction)],
              ["결제수단 환불액", won(claim.refund_cash_amount)],
              ["적립금 복원", won(claim.refund_points_restore)],
              ["구매적립 회수", won(claim.refund_points_revoke)],
              ["재입고", claim.restock ? "예" : "아니오"],
            ]}
          />
        </section>
      )}

      {claim.status === "requested" && (
        <ClaimStatusForm
          claimId={claim.id}
          hint="신청 내용을 확인하고 승인하면 회원에게 회수(반송) 안내가 진행됩니다."
          steps={[
            { to: "approved", label: "승인" },
            { to: "rejected", label: "거절", tone: "outline" },
          ]}
        />
      )}

      {claim.status === "approved" && (
        <ClaimStatusForm
          claimId={claim.id}
          hint="반송된 상품을 받아 검수했으면 회수 확인을 누릅니다."
          steps={[
            { to: "collected", label: "회수 확인" },
            { to: "rejected", label: "거절", tone: "outline" },
          ]}
        />
      )}

      {claim.status === "collected" && !isReturn && (
        <ClaimStatusForm
          claimId={claim.id}
          hint="교환 상품을 재발송한 뒤 완료 처리합니다. 교환은 금액 이동이 없습니다."
          steps={[{ to: "completed", label: "교환 완료(재발송)" }]}
        />
      )}

      {claim.status === "collected" && isReturn && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">환불 견적</h2>
          {quoteError || !quote ? (
            <p className="rounded-field border border-sale px-5 py-4 text-[14px] text-sale">
              환불 견적을 계산하지 못했습니다: {quoteError ?? "알 수 없는 오류"}
            </p>
          ) : (
            <>
              <Grid rows={quoteRows(quote)} />
              <NoticeBox
                title="환불 실행 전 확인"
                items={[
                  "결제수단 환불액만큼 토스페이먼츠 부분취소가 요청되고, 성공한 뒤에만 적립금 복원·회수와 재고 반영이 확정됩니다.",
                  "단순변심 반품은 반품배송비(무료배송 조건이 깨지면 최초 배송비 포함)를 차감합니다.",
                  "장부 확정 단계에서 실패하면 같은 버튼으로 다시 실행하면 이어서 처리됩니다.",
                ]}
              />
              <ClaimRefundForm
                claimId={claim.id}
                expectedCash={quote.cashAmount}
                defaultRestock={claim.reason_type === "defect" ? false : claim.restock}
                disabledReason={missingAccount}
              />
            </>
          )}
        </section>
      )}
    </>
  );
}
