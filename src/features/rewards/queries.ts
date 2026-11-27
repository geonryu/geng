import { cache } from "react";

import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 회원 적립금 · 쿠폰 조회 (0014_rewards.sql). 세션 클라이언트 + RLS(본인 것만).
 * 잔액은 원장 합계다 — 별도 잔액 컬럼이 없다.
 */
export type PointEntry = {
  id: number;
  kind: "earn" | "use" | "restore" | "revoke" | "admin";
  amount: number;
  reason: string;
  createdAt: string;
};

export const POINT_KIND_LABEL: Record<PointEntry["kind"], string> = {
  earn: "구매 적립",
  use: "주문 사용",
  restore: "사용 복원",
  revoke: "적립 회수",
  admin: "관리자 조정",
};

export const listPointLedger = cache(async (memberId: string): Promise<PointEntry[]> => {
  if (!hasSupabaseEnv()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("point_ledger")
    .select("id, kind, amount, reason, created_at")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false })
    .limit(500);
  return (data ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    reason: row.reason,
    createdAt: row.created_at,
  }));
});

export const getPointBalance = cache(async (memberId: string): Promise<number> => {
  if (!hasSupabaseEnv()) return 0;
  const supabase = await createClient();
  const { data } = await supabase.from("point_ledger").select("amount").eq("member_id", memberId);
  return (data ?? []).reduce((sum, row) => sum + (row.amount as number), 0);
});

export const getPointEarnRate = cache(async (): Promise<number> => {
  if (!hasSupabaseEnv()) return 1;
  const supabase = await createClient();
  const { data } = await supabase.from("shop_settings").select("point_earn_rate").maybeSingle();
  return Number(data?.point_earn_rate ?? 1);
});

export type MemberCoupon = {
  id: string;
  name: string;
  discountType: "fixed" | "percent";
  discountValue: number;
  maxDiscount: number | null;
  minOrderAmount: number;
  validUntil: string | null;
  usedAt: string | null;
  /** 지금 주문에 쓸 수 있는지 (미사용 · 활성 · 기간 안) */
  usable: boolean;
};

export const listMemberCoupons = cache(async (memberId: string): Promise<MemberCoupon[]> => {
  if (!hasSupabaseEnv()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("member_coupons")
    .select(
      "id, used_at, coupon:coupons(name, discount_type, discount_value, max_discount, min_order_amount, valid_from, valid_until, is_active)",
    )
    .eq("member_id", memberId)
    .order("issued_at", { ascending: false });

  const now = Date.now();
  return ((data ?? []) as unknown as {
    id: string;
    used_at: string | null;
    coupon: {
      name: string;
      discount_type: "fixed" | "percent";
      discount_value: number;
      max_discount: number | null;
      min_order_amount: number;
      valid_from: string | null;
      valid_until: string | null;
      is_active: boolean;
    } | null;
  }[])
    .filter((row) => row.coupon !== null)
    .map((row) => {
      const coupon = row.coupon!;
      const started = !coupon.valid_from || Date.parse(coupon.valid_from) <= now;
      const notEnded = !coupon.valid_until || Date.parse(coupon.valid_until) > now;
      return {
        id: row.id,
        name: coupon.name,
        discountType: coupon.discount_type,
        discountValue: coupon.discount_value,
        maxDiscount: coupon.max_discount,
        minOrderAmount: coupon.min_order_amount,
        validUntil: coupon.valid_until,
        usedAt: row.used_at,
        usable: row.used_at === null && coupon.is_active && started && notEnded,
      };
    });
});
