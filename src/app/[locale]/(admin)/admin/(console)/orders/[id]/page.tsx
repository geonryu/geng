import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { channelLabel } from "@/features/orders/channels";
import { OwnOrderAdmin } from "@/features/orders/components/own-order-admin";
import { getOrder, getOwnOrder } from "@/features/orders/queries";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "주문 상세" };

type Item = { id: string; product_name: string; option_label: string | null; quantity: number; unit_amount: number };

/**
 * 주문 상세 (IA: ADM-ORD-002).
 * 외부 채널 사본은 조회 전용이다 — 취소·환불은 원본 채널이 소유한다 (AGENTS.md §1).
 * 자사몰 주문은 OwnOrderAdmin 에서 출고 진행·취소를 한다.
 */
export default async function AdminOrderDetailPage(props: PageProps<"/[locale]/admin/orders/[id]">) {
  await requireAdmin("orders");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const order = await getOrder(id);
  if (!order) {
    // 외부 채널 사본이 아니면 자사몰 주문이다 (같은 목록에서 같은 id 경로로 들어온다)
    const own = await getOwnOrder(id);
    if (!own) notFound();
    return <OwnOrderAdmin order={own} />;
  }

  const items = (order.unified_order_items ?? []) as Item[];
  const won = (value: number) => `${formatWon(value)}${order.currency === "KRW" ? "원" : ` ${order.currency}`}`;

  return (
    <>
      <AdminPageHeader
        section="주문"
        title={order.external_order_no}
        actions={
          <LocaleLink href="/admin/orders" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-field border border-line bg-line md:grid-cols-4">
        {[
          ["채널", channelLabel(order.channel)],
          ["채널 상태", <StatusBadge key="s">{order.status}</StatusBadge>],
          ["주문일시", kstDateTime(order.ordered_at)],
          ["주문자", order.orderer_name ?? "-"],
          ["주문금액", won(order.total_amount)],
          ["회원 연결", order.member_id ? "연결됨" : "비회원 · 미연결"],
          ["마지막 동기화", kstDateTime(order.synced_at)],
        ].map(([label, value]) => (
          <div key={String(label)} className="flex flex-col gap-1 bg-white px-5 py-4">
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="text-[14px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">주문 상품</h2>
        <AdminTable<Item>
          rows={items}
          rowKey={(item) => item.id}
          columns={[
            { key: "name", label: "상품명", width: "2fr", render: (item) => item.product_name },
            { key: "option", label: "옵션", render: (item) => item.option_label ?? "-" },
            { key: "qty", label: "수량", width: "80px", align: "end", render: (item) => item.quantity },
            { key: "unit", label: "판매가", width: "120px", align: "end", render: (item) => won(item.unit_amount) },
            { key: "sum", label: "합계", width: "120px", align: "end", render: (item) => won(item.unit_amount * item.quantity) },
          ]}
        />
      </section>

      <p className="rounded-field bg-surface-soft px-5 py-4 text-[13px] text-muted">
        이 주문의 상태 변경·취소·환불은 {channelLabel(order.channel)} 관리자에서 처리합니다. 다음 동기화 때 이 화면에 반영됩니다.
      </p>
    </>
  );
}
