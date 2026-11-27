import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LocaleLink } from "@/components/ui/locale-link";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { HistoryPanel } from "@/features/account/components/history-panel";
import { MyPageShell } from "@/features/account/components/mypage-shell";
import { getCurrentMember, getMemberSummary, getOrderStatusCounts } from "@/features/account/queries";
import { listMemberOrders } from "@/features/orders/member-queries";
import { ORDER_STATUS_LABEL } from "@/features/orders/state";
import { loginPath } from "@/i18n/server";
import { kstDate } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = {
  title: "주문/배송내역 | Gen.G Online Store",
};

/** 주문/배송내역 — Figma 최종화면 (node 277:6603) */
const COLUMNS = [
  { key: "date", label: "주문일자", width: 130 },
  { key: "number", label: "주문번호", width: 174 },
  { key: "name", label: "상품명", width: 304, align: "start" as const },
  { key: "amount", label: "주문금액", width: 130 },
  { key: "status", label: "배송현황", width: 130 },
];

export default async function MyPageOrdersPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/mypage/orders"));

  const [summary, counts, orders] = await Promise.all([
    getMemberSummary(member.id),
    getOrderStatusCounts(member.id),
    listMemberOrders(member.id),
  ]);

  const statusCells = [
    { label: "입금전", value: counts.pending },
    { label: "배송준비중", value: counts.preparing },
    { label: "배송중", value: counts.shipping },
    { label: "배송완료", value: counts.delivered },
    { label: "취소", value: counts.cancelled },
    { label: "교환/반품", value: counts.claimed },
  ];

  const rows = orders.map((order) => ({
    date: kstDate(new Date(order.createdAt)),
    number: (
      <LocaleLink href={`/mypage/orders/${order.orderNo}`} className="underline">
        {order.orderNo}
      </LocaleLink>
    ),
    name: order.orderName,
    amount: `${formatWon(order.totalAmount)}원`,
    status: ORDER_STATUS_LABEL[order.status],
  }));

  return (
    <>
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "마이페이지", href: "/mypage" },
          { label: "주문/배송내역" },
        ]}
      />

      <MyPageShell member={member} summary={summary} activeHref="/mypage/orders">
        <div className="flex w-full items-stretch overflow-x-auto rounded-field border border-line bg-white">
          <div className="flex h-[98px] w-[162px] shrink-0 flex-col justify-center gap-2 pl-5">
            <p className="text-[16px] font-bold text-ink">주문내역</p>
            <p className="text-[13px] text-muted">(최근 3개월 기준)</p>
          </div>
          {statusCells.map((status) => (
            <div
              key={status.label}
              className="flex h-[98px] min-w-[117px] flex-1 flex-col justify-center gap-2 border-l border-line pl-5"
            >
              <p className="text-[16px] font-bold text-ink">{status.value}</p>
              <p className="text-[14px] text-muted">{status.label}</p>
            </div>
          ))}
        </div>

        <HistoryPanel
          title="최근주문내역"
          columns={COLUMNS}
          rows={rows}
          footnote={
            <span>
              환불/교환은{" "}
              <LocaleLink href="/mypage/claims" className="text-sale">
                취소/반품/교환 내역
              </LocaleLink>
              에서 확인할 수 있습니다.
            </span>
          }
        />
      </MyPageShell>
    </>
  );
}
