import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { NoticeBox } from "@/components/ui/notice-box";
import { MyPageShell } from "@/features/account/components/mypage-shell";
import { getCurrentMember, getMemberSummary } from "@/features/account/queries";
import { CancelOrder } from "@/features/orders/components/cancel-order";
import { ClaimRequest } from "@/features/orders/components/claim-request";
import {
  CLAIM_REASON_LABEL,
  CLAIM_STATUS_LABEL,
  getMemberOrder,
  getReturnFee,
  listMemberClaims,
} from "@/features/orders/member-queries";
import { ORDER_STATUS_LABEL, isMemberCancelable } from "@/features/orders/state";
import { bankName } from "@/features/payments/banks";
import { loginPath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = {
  title: "주문 상세 | Gen.G Online Store",
};

/** 주문 상세 — **Figma 시안 없음**. 주문/배송내역(node 277:6603)의 표 위계를 따른다. */
export default async function MyPageOrderDetailPage(props: PageProps<"/[locale]/mypage/orders/[orderNo]">) {
  const { orderNo } = await props.params;
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath(`/mypage/orders/${orderNo}`));
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderNo)) notFound();

  const [summary, order, claims, returnFee] = await Promise.all([
    getMemberSummary(member.id),
    getMemberOrder(member.id, orderNo),
    listMemberClaims(member.id),
    getReturnFee(),
  ]);
  if (!order) notFound();

  const orderClaims = claims.filter((claim) => claim.orderNo === order.orderNo);
  // 반품 가능 수량 = 주문 수량 − (거절 제외) 반품 신청 수량
  const returnedOf = (orderItemId: string) =>
    orderClaims
      .filter((claim) => claim.claimType === "return" && claim.status !== "rejected")
      .flatMap((claim) => claim.items)
      .filter((item) => item.orderItemId === orderItemId)
      .reduce((sum, item) => sum + item.quantity, 0);
  const claimable =
    (order.status === "shipped" || order.status === "delivered") &&
    !orderClaims.some((claim) => ["requested", "approved", "collected"].includes(claim.status));

  const va = order.payment?.virtualAccount ?? null;
  const cancelable = isMemberCancelable(order.status);
  const needsRefundAccount = order.status === "paid" && order.payment?.method === "가상계좌";

  return (
    <>
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "마이페이지", href: "/mypage" },
          { label: "주문/배송내역", href: "/mypage/orders" },
          { label: order.orderNo },
        ]}
      />

      <MyPageShell member={member} summary={summary} activeHref="/mypage/orders">
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] font-bold text-ink">주문번호 {order.orderNo}</h2>
              <p className="text-[13px] text-muted">
                {kstDateTime(order.createdAt)} · <b className="text-ink">{ORDER_STATUS_LABEL[order.status]}</b>
              </p>
            </div>
            {cancelable && <CancelOrder orderNo={order.orderNo} needsRefundAccount={needsRefundAccount} />}
          </div>

          {claimable && (
            <ClaimRequest
              orderNo={order.orderNo}
              returnFee={returnFee}
              needsRefundAccount={order.payment?.method === "가상계좌"}
              items={order.items.map((item) => ({
                id: item.id,
                productName: item.productName,
                optionLabel: item.optionLabel,
                quantity: item.quantity,
                returnable: Math.max(0, item.quantity - returnedOf(item.id)),
              }))}
            />
          )}

          {orderClaims.length > 0 && (
            <NoticeBox
              title="교환/반품 진행"
              items={orderClaims.map(
                (claim) =>
                  `${kstDateTime(claim.createdAt)} · ${claim.claimType === "return" ? "반품" : "교환"} (${
                    CLAIM_REASON_LABEL[claim.reasonType] ?? claim.reasonType
                  }) · ${CLAIM_STATUS_LABEL[claim.status] ?? claim.status}${
                    claim.refundCashAmount !== null ? ` · 환불 ${formatWon(claim.refundCashAmount)}원` : ""
                  }`,
              )}
            />
          )}

          {order.status === "awaiting_deposit" && va && (
            <NoticeBox
              title="입금 안내"
              items={[
                `${bankName(va.bankCode)} ${va.accountNumber} (예금주 ${va.customerName || "토스페이먼츠"})`,
                `입금 기한 ${kstDateTime(va.dueDate)} — 기한이 지나면 주문이 자동 취소됩니다.`,
                `입금 금액 ${formatWon(order.totalAmount)}원`,
              ]}
            />
          )}

          <ul className="flex flex-col border-t border-ink">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 border-b border-line py-4">
                <div className="relative size-[76px] shrink-0">
                  <Image
                    src={item.thumbnailSrc ?? "/assets/icons/empty-state.svg"}
                    alt=""
                    fill
                    sizes="76px"
                    className="object-cover"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="text-[14px] font-bold text-ink">{item.productName}</p>
                  {item.optionLabel && <p className="text-[13px] text-muted">옵션 : {item.optionLabel}</p>}
                  <p className="text-[13px] text-muted">
                    {formatWon(item.unitPrice)}원 × {item.quantity}개
                  </p>
                </div>
                <p className="shrink-0 text-[15px] font-bold text-ink">{formatWon(item.lineAmount)}원</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-px overflow-hidden rounded-field border border-line bg-line md:grid-cols-2">
          <dl className="flex flex-col gap-2 bg-white p-5 text-[14px]">
            <dt className="text-[13px] text-muted">결제 금액</dt>
            <dd className="text-ink">
              상품 {formatWon(order.itemsAmount)}원 + 배송비 {formatWon(order.shippingAmount)}원 ={" "}
              <b>{formatWon(order.totalAmount)}원</b>
            </dd>
            <dt className="mt-2 text-[13px] text-muted">결제 수단</dt>
            <dd className="text-ink">{order.payment?.method ?? "-"}</dd>
            {order.payment && order.payment.canceledAmount > 0 && (
              <>
                <dt className="mt-2 text-[13px] text-muted">취소 금액</dt>
                <dd className="text-ink">{formatWon(order.payment.canceledAmount)}원</dd>
              </>
            )}
          </dl>
          <dl className="flex flex-col gap-2 bg-white p-5 text-[14px]">
            <dt className="text-[13px] text-muted">배송지</dt>
            <dd className="text-ink">
              {order.recipient.name} · {order.recipient.phone}
              <br />({order.recipient.postcode}) {order.recipient.address} {order.recipient.addressDetail ?? ""}
            </dd>
            {order.recipient.memo && (
              <>
                <dt className="mt-2 text-[13px] text-muted">배송 메모</dt>
                <dd className="text-ink">{order.recipient.memo}</dd>
              </>
            )}
          </dl>
        </section>
      </MyPageShell>
    </>
  );
}
