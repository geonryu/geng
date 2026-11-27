import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { HistoryPanel } from "@/features/account/components/history-panel";
import { MyPageShell } from "@/features/account/components/mypage-shell";
import { getCurrentMember, getMemberSummary } from "@/features/account/queries";
import { CLAIM_REASON_LABEL, CLAIM_STATUS_LABEL, listMemberClaims, listMemberOrders } from "@/features/orders/member-queries";
import { ORDER_STATUS_LABEL } from "@/features/orders/state";
import { loginPath } from "@/i18n/server";
import { kstDate } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = {
  title: "취소/반품/교환 내역 | Gen.G Online Store",
};

/**
 * 취소/반품/교환 내역 — **Figma 시안 없음**. 주문/배송내역(node 277:6603)의 표 뼈대를 따른다.
 * 자사몰 주문의 취소(출고 전)와 교환·반품 신청을 함께 보여준다. 신청은 주문 상세에서 한다.
 */
const COLUMNS = [
  { key: "date", label: "신청일자", width: 120 },
  { key: "order", label: "주문번호", width: 170 },
  { key: "type", label: "구분", width: 90 },
  { key: "items", label: "상품", width: 254, align: "start" as const },
  { key: "status", label: "상태", width: 130 },
  { key: "refund", label: "환불", width: 120 },
];

export default async function MyPageClaimsPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/mypage/claims"));

  const [summary, claims, orders] = await Promise.all([
    getMemberSummary(member.id),
    listMemberClaims(member.id),
    listMemberOrders(member.id),
  ]);

  const orderLink = (orderNo: string) => (
    <LocaleLink href={`/mypage/orders/${orderNo}`} className="underline">
      {orderNo}
    </LocaleLink>
  );

  const rows = [
    ...claims.map((claim) => ({
      sortKey: claim.createdAt,
      date: kstDate(new Date(claim.createdAt)),
      order: orderLink(claim.orderNo),
      type: `${claim.claimType === "return" ? "반품" : "교환"}`,
      items: `${claim.items.map((item) => `${item.productName}${item.optionLabel ? `(${item.optionLabel})` : ""} ×${item.quantity}`).join(", ")} · ${CLAIM_REASON_LABEL[claim.reasonType] ?? ""}`,
      status: CLAIM_STATUS_LABEL[claim.status] ?? claim.status,
      refund:
        claim.refundCashAmount !== null
          ? `${formatWon(claim.refundCashAmount)}원${claim.refundPointsRestore ? ` +적립금 ${formatWon(claim.refundPointsRestore)}` : ""}`
          : "-",
    })),
    ...orders
      .filter((order) => order.status === "canceled")
      .map((order) => ({
        sortKey: order.createdAt,
        date: kstDate(new Date(order.createdAt)),
        order: orderLink(order.orderNo),
        type: "취소",
        items: order.orderName,
        status: ORDER_STATUS_LABEL[order.status],
        refund: `${formatWon(order.totalAmount)}원`,
      })),
  ]
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .map((row) => {
      const { sortKey, ...rest } = row;
      void sortKey;
      return rest;
    });

  return (
    <>
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "마이페이지", href: "/mypage" },
          { label: "취소/반품/교환 내역" },
        ]}
      />

      <MyPageShell member={member} summary={summary} activeHref="/mypage/claims">
        {rows.length === 0 ? (
          <section className="flex flex-col gap-5">
            <h2 className="text-[16px] font-bold text-ink">취소/반품/교환 내역</h2>
            <EmptyState
              message="취소·반품·교환 내역이 없습니다."
              action={{ label: "주문/배송내역 보기", href: "/mypage/orders" }}
            />
          </section>
        ) : (
          <HistoryPanel title="취소/반품/교환 내역" columns={COLUMNS} rows={rows} />
        )}

        <NoticeBox
          title="안내"
          items={[
            "출고 전 주문은 주문 상세에서 바로 취소할 수 있습니다.",
            "교환·반품은 배송이 시작된 주문의 상세 화면에서 신청합니다. 단순 변심은 배송완료 후 7일 이내입니다.",
            "반품 환불은 상품 회수 확인 후 결제수단으로 환불되며, 적립금 사용분은 적립금으로 복원됩니다.",
          ]}
        />
      </MyPageShell>
    </>
  );
}
