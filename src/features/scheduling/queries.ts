import { createClient } from "@/lib/supabase/server";
import { addDays, kstDayStart, kstTime } from "@/lib/utils/kst";

export type ScheduleRow = {
  id: string;
  groupId: string;
  targetType: "product" | "banner";
  targetName: string;
  productStatus: string | null;
  bannerActive: boolean | null;
  channels: string[];
  runAt: string;
  status: string;
  memo: string | null;
  runs: { channel: string | null; status: string; message: string | null }[];
};

/** 하루치 예약 (KST) — 시각순 */
export async function listSchedulesForDay(day: string): Promise<ScheduleRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("schedules")
    .select(
      "id, group_id, target_type, product_status, banner_active, channels, run_at, status, memo, products(name), banners(title_lines, slot), schedule_runs(channel, status, message)",
    )
    .gte("run_at", kstDayStart(day))
    .lt("run_at", kstDayStart(addDays(day, 1)))
    .order("run_at");

  return (data ?? []).map((row) => {
    const product = row.products as unknown as { name: string } | null;
    const banner = row.banners as unknown as { title_lines: string[]; slot: string } | null;
    return {
      id: row.id,
      groupId: row.group_id,
      targetType: row.target_type,
      targetName:
        product?.name ??
        (banner ? `${banner.slot === "main" ? "메인" : "서브"} 배너 · ${banner.title_lines.join(" ")}` : "(삭제됨)"),
      productStatus: row.product_status,
      bannerActive: row.banner_active,
      channels: row.channels ?? [],
      runAt: row.run_at,
      status: row.status,
      memo: row.memo,
      runs: (row.schedule_runs ?? []) as ScheduleRow["runs"],
    };
  });
}

/** 슬롯별 대기 예약 수 — 같은 시각 몰림 경고용 (채널 push 가 있는 상품 예약 기준) */
export function slotLoad(rows: ScheduleRow[]) {
  const load: Record<string, number> = {};
  for (const row of rows) {
    if (row.status !== "pending" || row.channels.length === 0) continue;
    const slot = kstTime(row.runAt);
    load[slot] = (load[slot] ?? 0) + row.channels.length;
  }
  return load;
}

export type PickerOption = { id: string; label: string; hint?: string };

export async function listScheduleTargets() {
  const supabase = await createClient();
  const [{ data: products }, { data: banners }] = await Promise.all([
    supabase.from("products").select("id, name, status, source").order("created_at", { ascending: false }).limit(500),
    supabase.from("banners").select("id, title_lines, slot, is_active").order("sort_order"),
  ]);
  return {
    products: (products ?? []).map((p) => ({
      id: p.id as string,
      label: p.name as string,
      hint: `${p.source === "mirror" ? "미러" : "드래프트"} · ${p.status}`,
    })),
    banners: (banners ?? []).map((b) => ({
      id: b.id as string,
      label: `${b.slot === "main" ? "메인" : "서브"} · ${(b.title_lines as string[]).join(" ")}`,
      hint: b.is_active ? "노출 중" : "미노출",
    })),
  };
}

export type FailedScheduleRun = {
  scheduleId: string;
  targetName: string;
  runAt: string;
  channel: string | null;
  message: string | null;
  attemptedAt: string;
};

/** 최근 실패한 예약 실행 — 채널마다 마지막 결과가 실패인 것만 */
export async function listFailedScheduleRuns(): Promise<FailedScheduleRun[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("schedules")
    .select("id, run_at, products(name), banners(title_lines), schedule_runs(channel, status, message, attempted_at)")
    .in("status", ["failed", "partial"])
    .order("run_at", { ascending: false })
    .limit(50);

  return (data ?? []).flatMap((row) => {
    const product = row.products as unknown as { name: string } | null;
    const banner = row.banners as unknown as { title_lines: string[] } | null;
    const runs = ((row.schedule_runs ?? []) as { channel: string | null; status: string; message: string | null; attempted_at: string }[])
      .slice()
      .sort((a, b) => a.attempted_at.localeCompare(b.attempted_at));
    const latest = new Map<string, (typeof runs)[number]>();
    for (const run of runs) latest.set(run.channel ?? "own", run);
    return [...latest.values()]
      .filter((run) => run.status === "failed")
      .map((run) => ({
        scheduleId: row.id as string,
        targetName: product?.name ?? banner?.title_lines.join(" ") ?? "(삭제됨)",
        runAt: row.run_at as string,
        channel: run.channel,
        message: run.message,
        attemptedAt: run.attempted_at,
      }));
  });
}
