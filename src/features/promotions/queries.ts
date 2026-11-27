import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * 프로모션(쿠폰 · 적립금) · 쇼핑몰 설정 조회.
 * coupons · member_coupons · point_ledger · shop_settings 는 로그인 세션 클라이언트로 읽는다 (is_admin() RLS).
 * members 에는 관리자 읽기 정책이 없어 회원 이름·아이디 조회만 service role 로 한다
 * (requireAdmin 을 통과한 화면에서만 호출된다).
 */
export const COUPONS_PAGE_SIZE = 30;
export const ISSUED_LIST_LIMIT = 200;

export type CouponRow = {
  id: string;
  name: string;
  discount_type: "fixed" | "percent";
  discount_value: number;
  max_discount: number | null;
  min_order_amount: number;
  valid_from: string | null;
  valid_until: string | null;
  issue_type: "all" | "code" | "targeted";
  code: string | null;
  is_active: boolean;
  created_at: string;
};

export type CouponWithCounts = CouponRow & { issued: number; used: number };

const COUPON_COLUMNS =
  "id, name, discount_type, discount_value, max_discount, min_order_amount, valid_from, valid_until, issue_type, code, is_active, created_at";

async function couponCounts(couponId: string) {
  const supabase = await createClient();
  const [issued, used] = await Promise.all([
    supabase.from("member_coupons").select("id", { count: "exact", head: true }).eq("coupon_id", couponId),
    supabase
      .from("member_coupons")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", couponId)
      .not("used_order_id", "is", null),
  ]);
  return { issued: issued.count ?? 0, used: used.count ?? 0 };
}

export async function listCoupons(page: number) {
  const supabase = await createClient();
  const from = (page - 1) * COUPONS_PAGE_SIZE;
  const { data, count, error } = await supabase
    .from("coupons")
    .select(COUPON_COLUMNS, { count: "exact" })
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, from + COUPONS_PAGE_SIZE - 1);
  if (error) return { rows: [] as CouponWithCounts[], total: 0, error: error.message };

  const coupons = (data ?? []) as unknown as CouponRow[];
  const counts = await Promise.all(coupons.map((coupon) => couponCounts(coupon.id)));
  return {
    rows: coupons.map((coupon, index) => ({ ...coupon, ...counts[index] })),
    total: count ?? 0,
    error: null as string | null,
  };
}

export async function getCoupon(id: string): Promise<CouponWithCounts | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("coupons").select(COUPON_COLUMNS).eq("id", id).maybeSingle();
  if (!data) return null;
  return { ...(data as unknown as CouponRow), ...(await couponCounts(id)) };
}

export type IssuedRow = {
  id: string;
  issuedAt: string;
  usedAt: string | null;
  usedOrderId: string | null;
  usedOrderNo: string | null;
  memberLabel: string;
};

/** 발급 회원 목록 (최근 ISSUED_LIST_LIMIT 건) */
export async function listIssuedMembers(couponId: string): Promise<IssuedRow[]> {
  const db = createAdminClient();
  const { data } = await db
    .from("member_coupons")
    .select("id, issued_at, used_at, used_order_id, member:members(name, login_id)")
    .eq("coupon_id", couponId)
    .order("issued_at", { ascending: false })
    .limit(ISSUED_LIST_LIMIT);

  const rows = (data ?? []) as unknown as {
    id: string;
    issued_at: string;
    used_at: string | null;
    used_order_id: string | null;
    member: { name: string; login_id: string } | null;
  }[];

  const orderIds = rows.map((row) => row.used_order_id).filter((value): value is string => Boolean(value));
  const orderNos = new Map<string, string>();
  if (orderIds.length > 0) {
    const { data: orders } = await db.from("orders").select("id, order_no").in("id", orderIds);
    for (const order of orders ?? []) orderNos.set(order.id as string, order.order_no as string);
  }

  return rows.map((row) => ({
    id: row.id,
    issuedAt: row.issued_at,
    usedAt: row.used_at,
    usedOrderId: row.used_order_id,
    usedOrderNo: row.used_order_id ? (orderNos.get(row.used_order_id) ?? null) : null,
    memberLabel: row.member ? `${row.member.name} (${row.member.login_id})` : "-",
  }));
}

export type MemberHit = { id: string; login_id: string; name: string; email: string };

/** 아이디 · 이름 검색 (PostgREST or 필터 문법을 깨는 문자는 지운다) */
export async function searchMembers(q: string): Promise<MemberHit[]> {
  const term = q.replace(/[%,()*\\:"']/g, "").trim();
  if (term.length < 2) return [];
  const { data } = await createAdminClient()
    .from("members")
    .select("id, login_id, name, email")
    .or(`login_id.ilike.%${term}%,name.ilike.%${term}%`)
    .order("login_id")
    .limit(20);
  return (data ?? []) as MemberHit[];
}

export async function getMember(id: string): Promise<MemberHit | null> {
  const { data } = await createAdminClient().from("members").select("id, login_id, name, email").eq("id", id).maybeSingle();
  return (data as MemberHit | null) ?? null;
}

export async function pointBalance(memberId: string): Promise<number> {
  const { data, error } = await createAdminClient().rpc("point_balance", { p_member: memberId });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export type LedgerRow = {
  id: number;
  kind: "earn" | "use" | "restore" | "revoke" | "admin";
  amount: number;
  reason: string;
  created_at: string;
  created_by: string | null;
  order: { id: string; order_no: string } | null;
};

export const POINT_KIND_LABEL: Record<LedgerRow["kind"], string> = {
  earn: "구매적립",
  use: "사용",
  restore: "복원",
  revoke: "회수",
  admin: "관리자 조정",
};

export const LEDGER_LIMIT = 200;

export async function listLedger(memberId: string): Promise<LedgerRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("point_ledger")
    .select("id, kind, amount, reason, created_at, created_by, order:orders(id, order_no)")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(LEDGER_LIMIT);
  return (data ?? []) as unknown as LedgerRow[];
}

export type ShopSettings = {
  point_earn_rate: number;
  min_payment_amount: number;
  return_fee: number;
  exchange_fee: number;
  updated_at: string;
};

export async function getShopSettings(): Promise<ShopSettings | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("shop_settings")
    .select("point_earn_rate, min_payment_amount, return_fee, exchange_fee, updated_at")
    .eq("id", true)
    .maybeSingle();
  if (!data) return null;
  return { ...(data as unknown as ShopSettings), point_earn_rate: Number(data.point_earn_rate) };
}
