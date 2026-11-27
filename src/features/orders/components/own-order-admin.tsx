import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { adminCancelOrder, advanceOrder } from "@/features/orders/actions";
import type { OwnOrderDetail } from "@/features/orders/queries";
import { ADMIN_FORWARD, ORDER_STATUS_LABEL, isOrderStatus, type OrderStatus } from "@/features/orders/state";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

type Item = OwnOrderDetail["order_items"][number];
type History = OwnOrderDetail["order_status_history"][number];

const label = (status: string | null) =>
  status && isOrderStatus(status) ? ORDER_STATUS_LABEL[status] : (status ?? "-");

const ACTOR: Record<string, string> = { member: "회원", admin: "관리자", system: "시스템", toss: "토스페이먼츠" };

/**
 * 자사몰 주문 상세 (관리자). 내 DB 가 원본이라 여기서 출고 진행·취소를 한다.
 * 버튼은 transition_order() 전이표가 허용하는 것만 보인다 (최종 판단은 DB).
 */
export function OwnOrderAdmin({ order }: { order: OwnOrderDetail }) {
  const status = (isOrderStatus(order.status) ? order.status : "expired") as OrderStatus;
  const next = ADMIN_FORWARD[status];
  const payment = order.payments[0] ?? null;
  // 입금된 가상계좌는 환불 계좌가 필요해 회원 화면에서만 취소할 수 있다.
  const adminCancelable =
    status === "awaiting_deposit" || (status === "paid" && payment?.method !== "가상계좌");
  const won = (value: number) => `${formatWon(value)}원`;

  return (
    <>
      <AdminPageHeader
        section="주문"
        title={order.order_no}
        actions={
          <LocaleLink href="/admin/orders" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-field border border-line bg-line md:grid-cols-4">
        {[
          ["채널", "자사몰"],
          ["상태", <StatusBadge key="s" tone={status === "paid" ? "active" : "neutral"}>{label(order.status)}</StatusBadge>],
          ["주문일시", kstDateTime(order.created_at)],
          ["주문자", order.member ? `${order.member.name} (${order.member.login_id})` : "-"],
          ["결제금액", `${won(order.total_amount)} (배송비 ${won(order.shipping_amount)})`],
          ["결제수단", payment?.method ?? "-"],
          ["결제상태(토스)", payment ? `${payment.status}${payment.canceled_amount > 0 ? ` · 취소 ${won(payment.canceled_amount)}` : ""}` : "-"],
          ["결제일시", order.paid_at ? kstDateTime(order.paid_at) : "-"],
        ].map(([key, value]) => (
          <div key={String(key)} className="flex flex-col gap-1 bg-white px-5 py-4">
            <dt className="text-[12px] text-muted">{key}</dt>
            <dd className="text-[14px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {(next || adminCancelable) && (
        <div className="flex flex-wrap items-center gap-2 rounded-field border border-line px-5 py-4">
          <p className="mr-auto text-[13px] text-muted">
            Pasto 연동 전까지 출고 단계는 수동으로 넘깁니다. 취소는 결제 전액 취소 후 재고가 복원됩니다.
          </p>
          {next && (
            <form action={advanceOrder}>
              <input type="hidden" name="orderId" value={order.id} />
              <Button type="submit" size="sm">
                {ORDER_STATUS_LABEL[next]}(으)로 전환
              </Button>
            </form>
          )}
          {adminCancelable && (
            <form action={adminCancelOrder}>
              <input type="hidden" name="orderId" value={order.id} />
              <Button type="submit" size="sm" tone="outline">
                주문 취소
              </Button>
            </form>
          )}
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">주문 상품</h2>
        <AdminTable<Item>
          rows={order.order_items}
          rowKey={(item) => item.id}
          columns={[
            { key: "name", label: "상품명", width: "2fr", render: (item) => item.product_name },
            { key: "option", label: "옵션", render: (item) => item.option_label ?? "-" },
            { key: "sku", label: "SKU", render: (item) => item.sku },
            { key: "qty", label: "수량", width: "80px", align: "end", render: (item) => item.quantity },
            { key: "unit", label: "판매가", width: "120px", align: "end", render: (item) => won(item.unit_price) },
            { key: "sum", label: "합계", width: "120px", align: "end", render: (item) => won(item.line_amount) },
          ]}
        />
      </section>

      <section className="flex flex-col gap-2 rounded-field border border-line px-5 py-4 text-[14px] text-ink">
        <h2 className="text-[16px] font-bold">배송지</h2>
        <p>
          {order.recipient_name} · {order.recipient_phone}
        </p>
        <p>
          ({order.postcode}) {order.address} {order.address_detail ?? ""}
        </p>
        {order.delivery_memo && <p className="text-muted">메모: {order.delivery_memo}</p>}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">상태 이력</h2>
        <AdminTable<History>
          rows={[...order.order_status_history].sort((a, b) => a.created_at.localeCompare(b.created_at))}
          rowKey={(row) => String(row.id)}
          empty="이력이 없습니다."
          columns={[
            { key: "at", label: "일시", width: "160px", render: (row) => kstDateTime(row.created_at) },
            { key: "move", label: "전환", width: "1fr", render: (row) => `${label(row.from_status)} → ${label(row.to_status)}` },
            { key: "actor", label: "처리", width: "100px", render: (row) => ACTOR[row.actor] ?? row.actor },
            { key: "reason", label: "사유", width: "1.5fr", render: (row) => row.reason ?? "-" },
          ]}
        />
      </section>
    </>
  );
}
