import { OPEN_CLAIM_STATUSES, isClaimStatus } from "@/features/claims/labels";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * 교환/반품 조회 (ADM-CLM-001 · 002). claims · orders 는 로그인 세션 클라이언트로 읽는다 (is_admin() RLS).
 * members 에는 관리자 읽기 정책이 없어 회원 이름·아이디만 service role 로 따로 읽는다
 * (requireAdmin 을 통과한 화면에서만 호출된다).
 */
export const CLAIMS_PAGE_SIZE = 30;

type ItemEmbed = {
  quantity: number;
  order_item: { product_name: string; option_label: string | null; unit_price: number; quantity: number } | null;
};

export type ClaimRow = {
  id: string;
  createdAt: string;
  status: string;
  claimType: string;
  reasonType: string;
  orderId: string;
  orderNo: string;
  memberLabel: string;
  itemSummary: string;
};

export type MemberLabel = { name: string; login_id: string };

export async function memberLabels(ids: string[]): Promise<Map<string, MemberLabel>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data } = await createAdminClient().from("members").select("id, name, login_id").in("id", unique);
  return new Map((data ?? []).map((row) => [row.id as string, { name: row.name as string, login_id: row.login_id as string }]));
}

function summarize(items: ItemEmbed[]) {
  const names = items.map((item) => item.order_item?.product_name ?? "삭제된 상품");
  if (names.length === 0) return "-";
  const qty = items.reduce((sum, item) => sum + item.quantity, 0);
  return `${names[0]}${names.length > 1 ? ` 외 ${names.length - 1}건` : ""} (${qty}개)`;
}

const LIST_SELECT =
  "id, created_at, status, claim_type, reason_type, member_id, order_id, " +
  "order:orders(order_no), claim_items(quantity, order_item:order_items(product_name, option_label, unit_price, quantity))";

type RawRow = {
  id: string;
  created_at: string;
  status: string;
  claim_type: string;
  reason_type: string;
  member_id: string;
  order_id: string;
  order: { order_no: string } | null;
  claim_items: ItemEmbed[];
};

/**
 * 상태 필터가 없으면 처리할 건(접수·승인·회수완료)을 1쪽 맨 위에 모두 보이고,
 * 그 아래로 완료·거절 건을 최신순으로 쪽 나눔 한다.
 */
export async function listClaims({ status, page }: { status: string; page: number }) {
  const supabase = await createClient();
  const from = (page - 1) * CLAIMS_PAGE_SIZE;
  const to = from + CLAIMS_PAGE_SIZE - 1;

  let open: RawRow[] = [];
  let paged;
  if (isClaimStatus(status)) {
    paged = await supabase
      .from("claims")
      .select(LIST_SELECT, { count: "exact" })
      .eq("status", status)
      // 처리할 건은 오래된 것부터, 끝난 건은 최신부터
      .order("created_at", { ascending: OPEN_CLAIM_STATUSES.includes(status) })
      .range(from, to);
  } else {
    if (page === 1) {
      const { data, error } = await supabase
        .from("claims")
        .select(LIST_SELECT)
        .in("status", OPEN_CLAIM_STATUSES)
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) return { rows: [], total: 0, openCount: 0, error: error.message };
      open = (data ?? []) as unknown as RawRow[];
    }
    paged = await supabase
      .from("claims")
      .select(LIST_SELECT, { count: "exact" })
      .in("status", ["completed", "rejected"])
      .order("created_at", { ascending: false })
      .range(from, to);
  }
  if (paged.error) return { rows: [], total: 0, openCount: 0, error: paged.error.message };

  const raw = [...open, ...((paged.data ?? []) as unknown as RawRow[])];
  const members = await memberLabels(raw.map((row) => row.member_id));

  const rows: ClaimRow[] = raw.map((row) => {
    const member = members.get(row.member_id);
    return {
      id: row.id,
      createdAt: row.created_at,
      status: row.status,
      claimType: row.claim_type,
      reasonType: row.reason_type,
      orderId: row.order_id,
      orderNo: row.order?.order_no ?? "-",
      memberLabel: member ? `${member.name} (${member.login_id})` : "-",
      itemSummary: summarize(row.claim_items ?? []),
    };
  });
  return { rows, total: paged.count ?? 0, openCount: open.length, error: null as string | null };
}

export type ClaimDetail = {
  id: string;
  status: string;
  claim_type: string;
  reason_type: string;
  reason_detail: string | null;
  restock: boolean;
  member_id: string;
  refund_items_amount: number | null;
  refund_coupon_share: number | null;
  refund_shipping_deduction: number | null;
  refund_cash_amount: number | null;
  refund_points_restore: number | null;
  refund_points_revoke: number | null;
  refund_bank: string | null;
  refund_account_number: string | null;
  refund_holder_name: string | null;
  admin_note: string | null;
  created_at: string;
  approved_at: string | null;
  collected_at: string | null;
  completed_at: string | null;
  claim_items: (ItemEmbed & { order_item_id: string })[];
  order: {
    id: string;
    order_no: string;
    status: string;
    items_amount: number;
    shipping_amount: number;
    coupon_discount: number;
    points_used: number;
    total_amount: number;
    payments: { method: string | null; status: string; approved_amount: number; canceled_amount: number; created_at: string }[];
  } | null;
};

export async function getClaim(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("claims")
    .select(
      "id, status, claim_type, reason_type, reason_detail, restock, member_id, " +
        "refund_items_amount, refund_coupon_share, refund_shipping_deduction, refund_cash_amount, refund_points_restore, refund_points_revoke, " +
        "refund_bank, refund_account_number, refund_holder_name, admin_note, created_at, approved_at, collected_at, completed_at, " +
        "claim_items(order_item_id, quantity, order_item:order_items(product_name, option_label, unit_price, quantity)), " +
        "order:orders(id, order_no, status, items_amount, shipping_amount, coupon_discount, points_used, total_amount, " +
        "payments(method, status, approved_amount, canceled_amount, created_at))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const claim = data as unknown as ClaimDetail;
  const member = (await memberLabels([claim.member_id])).get(claim.member_id) ?? null;
  return { claim, member };
}
