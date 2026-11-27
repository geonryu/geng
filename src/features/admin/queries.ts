import type { AdminRole } from "@/features/admin/permissions";
import { createClient } from "@/lib/supabase/server";
import { addDays, kstDate, kstDayStart } from "@/lib/utils/kst";

export type AdminUserRow = {
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: string;
};

export async function listAdminUsers(): Promise<AdminUserRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_users")
    .select("user_id, email, name, role, is_active, created_at")
    .order("created_at");
  return (data ?? []).map((row) => ({
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    isActive: row.is_active,
    createdAt: row.created_at,
  }));
}

export async function listAuditLogs(limit = 100) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_audit_logs")
    .select("id, actor_email, action, target_type, target_id, changes, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

/**
 * 대시보드 (ADM-001). 화면이 묻는 질문은 "지금 내가 처리할 게 있나" 이므로
 * 처리 대기 건수를 먼저 모으고, 주문 흐름은 그 아래 참고로 둔다.
 * 실패한 조회는 null 로 두고 화면이 "—" 로 보여준다 (0 과 구분).
 */
export async function getDashboard() {
  const supabase = await createClient();
  const today = kstDate();
  const todayStart = kstDayStart(today);
  const weekStart = kstDayStart(addDays(today, -6));
  const now = new Date().toISOString();

  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    const { count, error } = await q;
    return error ? null : (count ?? 0);
  };

  const [
    todayOrders,
    weekOrders,
    pendingToday,
    failedSchedules,
    failedSyncs,
    failedJobs,
    lowStock,
    upcoming,
  ] = await Promise.all([
    // 자사몰 주문 + 외부 채널 사본 (admin_orders_v). 결제 전 · 만료 주문은 매출로 세지 않는다.
    supabase
      .from("admin_orders_v")
      .select("total_amount, currency")
      .gte("ordered_at", todayStart)
      .not("status", "in", "(pending_payment,expired)"),
    supabase
      .from("admin_orders_v")
      .select("channel, ordered_at")
      .gte("ordered_at", weekStart)
      .not("status", "in", "(pending_payment,expired)")
      .limit(10000),
    count(
      supabase
        .from("schedules")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .gte("run_at", now)
        .lt("run_at", kstDayStart(addDays(today, 1))),
    ),
    count(
      supabase
        .from("schedules")
        .select("id", { count: "exact", head: true })
        .in("status", ["failed", "partial"])
        .gte("run_at", weekStart),
    ),
    count(
      supabase
        .from("inventory_sync_runs")
        .select("id", { count: "exact", head: true })
        .eq("status", "failed")
        .gte("created_at", weekStart),
    ),
    count(
      supabase
        .from("ingestion_jobs")
        .select("id", { count: "exact", head: true })
        .eq("status", "failed")
        .gte("created_at", weekStart),
    ),
    supabase.from("inventory_items").select("quantity, low_stock_threshold").lte("quantity", 100).limit(5000),
    supabase
      .from("schedules")
      .select("id, run_at, target_type, product_status, banner_active, channels, products(name), banners(title_lines)")
      .eq("status", "pending")
      .gte("run_at", now)
      .order("run_at")
      .limit(6),
  ]);

  const byChannel = new Map<string, number>();
  const byDay = new Map<string, number>();
  for (const order of weekOrders.data ?? []) {
    byChannel.set(order.channel, (byChannel.get(order.channel) ?? 0) + 1);
    const day = kstDate(new Date(order.ordered_at));
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }

  return {
    today,
    todayOrderCount: todayOrders.error ? null : (todayOrders.data ?? []).length,
    todayOrderAmount: todayOrders.error
      ? null
      : (todayOrders.data ?? [])
          // 해외 채널 통화가 섞여도 원화만 합산한다 (환산은 정산 영역 — Phase 2)
          .filter((order) => order.currency === "KRW")
          .reduce((sum, order) => sum + (order.total_amount as number), 0),
    weekOrderCount: weekOrders.error ? null : (weekOrders.data ?? []).length,
    byChannel,
    byDay: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { day, count: byDay.get(day) ?? 0 };
    }),
    pendingToday,
    failedSchedules,
    failedSyncs,
    failedJobs,
    lowStock: lowStock.error
      ? null
      : (lowStock.data ?? []).filter((item) => item.quantity <= item.low_stock_threshold).length,
    upcoming: (upcoming.data ?? []).map((row) => {
      const product = row.products as unknown as { name: string } | null;
      const banner = row.banners as unknown as { title_lines: string[] } | null;
      return {
        id: row.id as string,
        runAt: row.run_at as string,
        name: product?.name ?? banner?.title_lines.join(" ") ?? "(삭제됨)",
        targetType: row.target_type as string,
        productStatus: row.product_status as string | null,
        bannerActive: row.banner_active as boolean | null,
        channels: (row.channels as string[]) ?? [],
      };
    }),
  };
}
