import { createClient } from "@/lib/supabase/server";
import { addDays, isDay, kstDayStart } from "@/lib/utils/kst";

/**
 * 통합 주문 조회 (ADM-ORD-001 · 002). 로그인 세션 클라이언트로 읽고,
 * is_admin() 이 관리자만 통과시킨다.
 *
 * 목록은 admin_orders_v — 자사몰 주문(orders) + 외부 채널 미러(unified_orders) 를 합친 view.
 * 쓰기 경로는 분리된다: 자사몰은 features/orders/actions(transition_order), 미러는 동기화 잡.
 */
export const ORDERS_PAGE_SIZE = 30;

export type OrderFilters = {
  channel?: string;
  status?: string;
  from?: string;
  to?: string;
  q?: string;
  page: number;
};

export type OrderRow = {
  id: string;
  /** own: 자사몰(내 DB 원본) · mirror: 외부 채널 사본 */
  source: "own" | "mirror";
  channel: string;
  externalOrderNo: string;
  ordererName: string | null;
  orderedAt: string;
  status: string;
  totalAmount: number;
  currency: string;
  itemSummary: string;
};

/** PostgREST or() 문법을 깨는 문자를 지운다. */
function safeTerm(value: string) {
  return value.replace(/[,()%*\\]/g, " ").trim();
}

export async function listOrders(filters: OrderFilters) {
  const supabase = await createClient();
  const from = (filters.page - 1) * ORDERS_PAGE_SIZE;

  let query = supabase
    .from("admin_orders_v")
    .select(
      "id, source, channel, external_order_no, orderer_name, ordered_at, status, total_amount, currency, item_summary",
      { count: "exact" },
    )
    .order("ordered_at", { ascending: false })
    .range(from, from + ORDERS_PAGE_SIZE - 1);

  if (filters.channel) query = query.eq("channel", filters.channel);
  if (filters.status) query = query.eq("status", filters.status);
  if (isDay(filters.from)) query = query.gte("ordered_at", kstDayStart(filters.from));
  if (isDay(filters.to)) query = query.lt("ordered_at", kstDayStart(addDays(filters.to, 1)));
  const term = filters.q ? safeTerm(filters.q) : "";
  if (term) query = query.or(`external_order_no.ilike.%${term}%,orderer_name.ilike.%${term}%`);

  const { data, count, error } = await query;
  if (error) return { rows: [] as OrderRow[], total: 0, error: error.message };

  const rows: OrderRow[] = (data ?? []).map((order) => {
    return {
      id: order.id,
      source: order.source === "own" ? "own" : "mirror",
      channel: order.channel,
      externalOrderNo: order.external_order_no,
      ordererName: order.orderer_name,
      orderedAt: order.ordered_at,
      status: order.status,
      totalAmount: order.total_amount,
      currency: order.currency,
      itemSummary: order.item_summary ?? "-",
    };
  });
  return { rows, total: count ?? 0 };
}

/** 필터 드롭다운용 — 채널이 보낸 상태값 그대로 (공통 상태 매핑 전) */
export async function listOrderStatuses() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_orders_v")
    .select("status")
    .order("ordered_at", { ascending: false })
    .limit(1000);
  return [...new Set((data ?? []).map((row) => row.status as string))].sort();
}

export async function getOrder(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("unified_orders")
    .select(
      "id, channel, external_order_no, orderer_name, ordered_at, status, total_amount, currency, synced_at, member_id, unified_order_items(id, product_name, option_label, quantity, unit_amount)",
    )
    .eq("id", id)
    .maybeSingle();
  return data;
}

/** 자사몰 주문 상세 (관리자). 결제 기록은 관리자 RLS 로 읽는다 — va_secret · raw 는 고르지 않는다. */
export async function getOwnOrder(id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select(
      "id, order_no, status, order_name, items_amount, shipping_amount, total_amount, currency, created_at, paid_at, canceled_at, expires_at, " +
        "recipient_name, recipient_phone, postcode, address, address_detail, delivery_memo, " +
        "member:members(name, login_id), " +
        "order_items(id, product_name, option_label, sku, unit_price, quantity, line_amount), " +
        "payments(payment_key, method, status, approved_amount, canceled_amount, approved_at), " +
        "order_status_history(id, from_status, to_status, actor, reason, created_at)",
    )
    .eq("id", id)
    .maybeSingle();
  return data as unknown as OwnOrderDetail | null;
}

export type OwnOrderDetail = {
  id: string;
  order_no: string;
  status: string;
  order_name: string;
  items_amount: number;
  shipping_amount: number;
  total_amount: number;
  currency: string;
  created_at: string;
  paid_at: string | null;
  canceled_at: string | null;
  expires_at: string | null;
  recipient_name: string;
  recipient_phone: string;
  postcode: string;
  address: string;
  address_detail: string | null;
  delivery_memo: string | null;
  member: { name: string; login_id: string } | null;
  order_items: {
    id: string;
    product_name: string;
    option_label: string | null;
    sku: string;
    unit_price: number;
    quantity: number;
    line_amount: number;
  }[];
  payments: {
    payment_key: string;
    method: string | null;
    status: string;
    approved_amount: number;
    canceled_amount: number;
    approved_at: string | null;
  }[];
  order_status_history: {
    id: number;
    from_status: string | null;
    to_status: string;
    actor: string;
    reason: string | null;
    created_at: string;
  }[];
};
