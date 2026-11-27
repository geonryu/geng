/**
 * 배송비 정책 — DB 함수 shipping_fee_for() (0011_orders.sql) 와 같은 값이어야 한다.
 * 화면 표시용 계산에만 쓴다. 실제 청구 금액은 create_order() 가 DB 가격으로 다시 계산한다.
 */
export const FREE_SHIPPING_THRESHOLD = 70000;
export const SHIPPING_FEE = 3000;

export function shippingFeeFor(itemsAmount: number): number {
  if (itemsAmount <= 0) return 0;
  return itemsAmount >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
}
