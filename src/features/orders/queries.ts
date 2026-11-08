import { createClient } from "@/lib/supabase/server";
import { addDays, isDay, kstDayStart } from "@/lib/utils/kst";

/**
 * 통합 주문 조회 (ADM-ORD-001 · 002). 로그인 세션 클라이언트로 읽고,
 * RLS 의 is_admin() 정책이 관리자만 통과시킨다. 쓰기는 없다 — read-model 이다.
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
    .from("unified_orders")
    .select(
      "id, channel, external_order_no, orderer_name, ordered_at, status, total_amount, currency, unified_order_items(product_name, quantity)",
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
    const items = (order.unified_order_items ?? []) as { product_name: string; quantity: number }[];
    const first = items[0]?.product_name ?? "-";
    return {
      id: order.id,
      channel: order.channel,
      externalOrderNo: order.external_order_no,
      ordererName: order.orderer_name,
      orderedAt: order.ordered_at,
      status: order.status,
      totalAmount: order.total_amount,
      currency: order.currency,
      itemSummary: items.length > 1 ? `${first} 외 ${items.length - 1}건` : first,
    };
  });
  return { rows, total: count ?? 0 };
}

/** 필터 드롭다운용 — 채널이 보낸 상태값 그대로 (공통 상태 매핑 전) */
export async function listOrderStatuses() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("unified_orders")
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
