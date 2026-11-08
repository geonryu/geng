"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type ScheduleFormState = { error?: string; message?: string };

const CHANNELS = ["cafe24", "bstage", "musinsa", "membership", "youtube"] as const;

const scheduleSchema = z
  .object({
    targetType: z.enum(["product", "banner"]),
    productId: z.string().uuid().optional(),
    productStatus: z.enum(["display", "on_sale", "sale_ended", "hidden"]).optional(),
    bannerId: z.string().uuid().optional(),
    bannerActive: z.enum(["true", "false"]).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "실행 일자를 고르세요"),
    time: z.string().regex(/^\d{2}:\d{2}$/, "실행 시각을 고르세요"),
    channels: z.array(z.enum(CHANNELS)),
    memo: z.string().max(200).optional(),
  })
  .refine((v) => Number(v.time.slice(3)) % 5 === 0, { message: "시각은 5분 단위여야 합니다", path: ["time"] })
  .refine((v) => v.targetType !== "product" || (v.productId && v.productStatus), {
    message: "상품과 전환 상태를 고르세요",
    path: ["productId"],
  })
  .refine((v) => v.targetType !== "banner" || (v.bannerId && v.bannerActive), {
    message: "배너와 노출 여부를 고르세요",
    path: ["bannerId"],
  });

const optional = (value: FormDataEntryValue | null) => (value ? String(value) : undefined);

/**
 * 예약 등록 (ADM-SCH-002). 상품 예약에 배너를 함께 고르면 같은 group_id 로 묶여
 * 같은 시각에 실행된다 (REQ003-03 "상품 진열 예약과 배너/팝업 오픈 연계").
 * 실행 시각은 KST 로 받는다.
 */
export async function createSchedule(_prev: ScheduleFormState, formData: FormData): Promise<ScheduleFormState> {
  const admin = await adminForAction("schedules");
  if ("error" in admin) return admin;

  const parsed = scheduleSchema.safeParse({
    targetType: formData.get("targetType"),
    productId: optional(formData.get("productId")),
    productStatus: optional(formData.get("productStatus")),
    bannerId: optional(formData.get("bannerId")),
    bannerActive: optional(formData.get("bannerActive")),
    date: formData.get("date"),
    time: formData.get("time"),
    channels: formData.getAll("channels").map(String),
    memo: optional(formData.get("memo")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요" };

  const v = parsed.data;
  const runAt = new Date(`${v.date}T${v.time}:00+09:00`);
  if (runAt.getTime() <= Date.now()) return { error: "지난 시각에는 예약할 수 없습니다." };

  const groupId = crypto.randomUUID();
  const rows = [];
  if (v.targetType === "product") {
    rows.push({
      group_id: groupId,
      target_type: "product",
      product_id: v.productId,
      product_status: v.productStatus,
      channels: v.channels,
      run_at: runAt.toISOString(),
      memo: v.memo ?? null,
      created_by: admin.userId,
    });
  }
  if (v.bannerId) {
    rows.push({
      group_id: groupId,
      target_type: "banner",
      banner_id: v.bannerId,
      banner_active: v.bannerActive !== "false",
      channels: [],
      run_at: runAt.toISOString(),
      memo: v.memo ?? null,
      created_by: admin.userId,
    });
  }

  const { error } = await createAdminClient().from("schedules").insert(rows);
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };

  await writeAuditLog(admin, {
    action: "schedule.create",
    targetType: "schedule_group",
    targetId: groupId,
    changes: { runAt: runAt.toISOString(), targets: rows.length, channels: v.channels },
  });
  revalidatePath("/[locale]/admin", "layout");
  return { message: `${v.date} ${v.time} 예약을 저장했습니다.` };
}

/** 대기 중인 예약만 취소할 수 있다. 이미 실행된 상태 전환은 되돌리지 않는다. */
export async function cancelSchedule(formData: FormData) {
  const admin = await adminForAction("schedules");
  if ("error" in admin) return;

  const id = String(formData.get("id") ?? "");
  const { data } = await createAdminClient()
    .from("schedules")
    .update({ status: "canceled" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (data) await writeAuditLog(admin, { action: "schedule.cancel", targetType: "schedule", targetId: id });
  revalidatePath("/[locale]/admin", "layout");
}
