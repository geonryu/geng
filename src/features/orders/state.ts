/**
 * 자사몰 주문 상태 — DB 의 order_status enum 과 transition_order() 전이표 (0011_orders.sql) 미러.
 *
 * 실제 전이는 DB 함수만 한다. 이 파일은 화면에서 "어떤 버튼을 보여줄지" 판단하는 용도다.
 * 전이표를 바꾸면 SQL 과 이 파일을 함께 바꾸고 state.test.ts 를 갱신한다.
 */
export const ORDER_STATUSES = [
  "pending_payment",
  "awaiting_deposit",
  "paid",
  "preparing",
  "shipped",
  "delivered",
  "canceled",
  "expired",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_payment: ["paid", "awaiting_deposit", "expired"],
  awaiting_deposit: ["paid", "expired"],
  paid: ["preparing", "canceled"],
  preparing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  canceled: [],
  expired: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "결제대기",
  awaiting_deposit: "입금대기",
  paid: "결제완료",
  preparing: "상품준비중",
  shipped: "배송중",
  delivered: "배송완료",
  canceled: "취소완료",
  expired: "주문취소",
};

/** 회원이 직접 취소할 수 있는 상태 — 출고 준비 전까지 */
export function isMemberCancelable(status: OrderStatus): boolean {
  return status === "paid" || status === "awaiting_deposit" || status === "pending_payment";
}

/** 관리자가 다음 단계로 넘길 수 있는 출고 진행 전이 (Pasto 연동 전 수동 운영) */
export const ADMIN_FORWARD: Partial<Record<OrderStatus, OrderStatus>> = {
  paid: "preparing",
  preparing: "shipped",
  shipped: "delivered",
};
