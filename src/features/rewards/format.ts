import type { MemberCoupon } from "./queries";

/** 쿠폰 혜택 문구 — 서버 · 클라이언트 양쪽에서 쓰는 순수 함수 (queries.ts 는 서버 전용) */
export function couponBenefitText(coupon: Pick<MemberCoupon, "discountType" | "discountValue" | "maxDiscount">) {
  if (coupon.discountType === "fixed") return `${coupon.discountValue.toLocaleString("ko-KR")}원 할인`;
  return `${coupon.discountValue}% 할인${coupon.maxDiscount ? ` (최대 ${coupon.maxDiscount.toLocaleString("ko-KR")}원)` : ""}`;
}
