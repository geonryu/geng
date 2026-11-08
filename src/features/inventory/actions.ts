"use server";

import { revalidatePath } from "next/cache";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { EVENTS, inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 연동 오류 재처리 (IA: ADM-CH-003 · REQ005-03). 실패 건을 같은 이벤트로 다시 보낸다.
 * 재고는 기록 시점 수량이 아니라 지금의 마스터 재고로 다시 보낸다 — 그 사이 바뀌었을 수 있다.
 */
export async function retryInventorySync(formData: FormData) {
  const admin = await adminForAction("channels");
  if ("error" in admin) return;

  const id = Number(formData.get("id"));
  const db = createAdminClient();
  const { data: run } = await db.from("inventory_sync_runs").select("sku").eq("id", id).eq("status", "failed").maybeSingle();
  if (!run) return;

  const { data: item } = await db.from("inventory_items").select("quantity").eq("sku", run.sku).maybeSingle();
  await db
    .from("inventory_sync_runs")
    .update({ status: "queued", message: null, finished_at: null, quantity: item?.quantity ?? 0 })
    .eq("id", id);
  try {
    await inngest.send({ name: EVENTS.inventoryPush, data: { runId: id } });
  } catch (error) {
    await db
      .from("inventory_sync_runs")
      .update({ status: "failed", message: `잡 서버 연결 실패: ${(error as Error).message}` })
      .eq("id", id);
    revalidatePath("/[locale]/admin/channels/errors", "page");
    return;
  }
  await writeAuditLog(admin, { action: "inventory.retry", targetType: "inventory_sync_run", targetId: String(id) });
  revalidatePath("/[locale]/admin/channels/errors", "page");
}

/** 예약의 실패한 채널 하나를 다시 보낸다. */
export async function retryScheduleChannel(formData: FormData) {
  const admin = await adminForAction("channels");
  if ("error" in admin) return;

  const scheduleId = String(formData.get("scheduleId") ?? "");
  const channel = String(formData.get("channel") ?? "");
  const db = createAdminClient();
  const { data: schedule } = await db
    .from("schedules")
    .select("product_id, product_status, status")
    .eq("id", scheduleId)
    .maybeSingle();
  if (!schedule?.product_id || !["failed", "partial"].includes(schedule.status as string)) return;

  try {
    await inngest.send({
      name: EVENTS.productStatusPush,
      data: { scheduleId, productId: schedule.product_id, status: schedule.product_status, channel },
    });
  } catch {
    // 잡 서버에 닿지 못하면 상태를 바꾸지 않는다 — 화면에 실패로 그대로 남는다.
    return;
  }
  await db.from("schedules").update({ status: "running" }).eq("id", scheduleId);
  await writeAuditLog(admin, { action: "schedule.retry", targetType: "schedule", targetId: scheduleId, changes: { channel } });
  revalidatePath("/[locale]/admin/channels/errors", "page");
}
