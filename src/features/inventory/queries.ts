import { createClient } from "@/lib/supabase/server";

export const INVENTORY_PAGE_SIZE = 50;

export type InventoryRow = {
  sku: string;
  name: string;
  quantity: number;
  lowStockThreshold: number;
  updatedAt: string;
  channels: string[];
};

/** 마스터 재고 (ADM-INV-001). low = 재고 부족만 */
export async function listInventory({ q, low, page }: { q?: string; low?: boolean; page: number }) {
  const supabase = await createClient();
  const from = (page - 1) * INVENTORY_PAGE_SIZE;

  let query = supabase
    .from("inventory_items")
    .select("sku, name, quantity, low_stock_threshold, updated_at, channel_skus(channel)", { count: "exact" })
    .order(low ? "quantity" : "updated_at", { ascending: Boolean(low) })
    .range(from, from + INVENTORY_PAGE_SIZE - 1);

  const term = q?.replace(/[,()%*\\]/g, " ").trim();
  if (term) query = query.or(`sku.ilike.%${term}%,name.ilike.%${term}%`);
  // 컬럼끼리 비교는 PostgREST 필터로 못 해서, 부족 기준의 상한(최대 기본값)으로 1차 거르고 아래에서 정확히 거른다.
  if (low) query = query.lte("quantity", 100);

  const { data, count, error } = await query;
  if (error) return { rows: [] as InventoryRow[], total: 0, error: error.message };

  let rows: InventoryRow[] = (data ?? []).map((item) => ({
    sku: item.sku,
    name: item.name,
    quantity: item.quantity,
    lowStockThreshold: item.low_stock_threshold,
    updatedAt: item.updated_at,
    channels: ((item.channel_skus ?? []) as { channel: string }[]).map((c) => c.channel),
  }));
  if (low) rows = rows.filter((row) => row.quantity <= row.lowStockThreshold);
  return { rows, total: low ? rows.length : (count ?? 0) };
}

export type SyncRunRow = {
  id: number;
  sku: string;
  channel: string;
  quantity: number;
  status: string;
  message: string | null;
  createdAt: string;
};

export async function listSyncRuns({ failedOnly = false, limit = 50 } = {}): Promise<SyncRunRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("inventory_sync_runs")
    .select("id, sku, channel, quantity, status, message, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (failedOnly) query = query.eq("status", "failed");
  const { data } = await query;
  return (data ?? []).map((run) => ({
    id: run.id,
    sku: run.sku,
    channel: run.channel,
    quantity: run.quantity,
    status: run.status,
    message: run.message,
    createdAt: run.created_at,
  }));
}
