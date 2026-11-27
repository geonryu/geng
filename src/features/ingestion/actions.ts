"use server";

import { revalidatePath } from "next/cache";

import { adminForAction, writeAuditLog, type Admin } from "@/features/admin/auth";
import { previewInventoryCsv, type InventoryCsvRow } from "@/features/ingestion/inventory-csv";
import { previewOrderCsv, type RowIssue } from "@/features/ingestion/order-csv";
import { SALES_CHANNELS } from "@/features/orders/channels";
import { EVENTS, inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ImportState = {
  error?: string;
  issues?: RowIssue[];
  jobId?: string;
  message?: string;
};

export type InventoryDiffRow = {
  sku: string;
  name: string;
  before: number | null;
  after: number;
};

export type InventoryPreviewState = {
  error?: string;
  issues?: RowIssue[];
  changed?: InventoryDiffRow[];
  unchanged?: number;
};

async function readFile(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return null;
  return { name: file.name, text: await file.text() };
}

/** 작업 + 행을 쌓고 커밋 이벤트를 보낸다. 이벤트 전송이 실패하면 작업을 실패로 닫는다. */
async function queueJob(
  admin: Admin,
  job: { kind: "orders" | "inventory"; channel: string | null; fileName: string; rowCount: number; recordCount: number },
  rows: { line: number }[],
  event: { name: string; data: Record<string, unknown> },
): Promise<ImportState> {
  const db = createAdminClient();
  const { data: created, error } = await db
    .from("ingestion_jobs")
    .insert({
      kind: job.kind,
      channel: job.channel,
      file_name: job.fileName,
      row_count: job.rowCount,
      record_count: job.recordCount,
      created_by: admin.userId,
    })
    .select("id")
    .single();
  if (error || !created) return { error: `작업을 만들지 못했습니다: ${error?.message}` };

  for (let i = 0; i < rows.length; i += 500) {
    const { error: rowError } = await db.from("ingestion_job_rows").insert(
      rows.slice(i, i + 500).map((row) => ({ job_id: created.id, line: row.line, payload: row })),
    );
    if (rowError) {
      await db.from("ingestion_jobs").update({ status: "failed", error: rowError.message }).eq("id", created.id);
      return { error: `행을 저장하지 못했습니다: ${rowError.message}` };
    }
  }

  try {
    await inngest.send({ name: event.name, data: { ...event.data, jobId: created.id } });
  } catch (sendError) {
    const message = `잡 서버에 연결하지 못했습니다: ${(sendError as Error).message}`;
    await db.from("ingestion_jobs").update({ status: "failed", error: message }).eq("id", created.id);
    return { error: message };
  }

  await writeAuditLog(admin, {
    action: `${job.kind}.import`,
    targetType: "ingestion_job",
    targetId: created.id,
    changes: { channel: job.channel, file: job.fileName, records: job.recordCount },
  });
  return { jobId: created.id };
}

/** 주문 CSV 커밋 (ADM-ORD-004). 브라우저 미리보기와 같은 검증을 서버에서 다시 한다. */
export async function submitOrderImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const admin = await adminForAction("orders");
  if ("error" in admin) return admin;

  const channel = String(formData.get("channel") ?? "");
  if (!SALES_CHANNELS.some((item) => item.id === channel)) return { error: "채널을 선택하세요." };

  const file = await readFile(formData);
  if (!file) return { error: "파일을 선택하세요." };

  const preview = previewOrderCsv(file.text);
  if (preview.missingColumns.length > 0) {
    return { error: `필수 열이 없습니다: ${preview.missingColumns.join(", ")}` };
  }
  if (preview.issues.length > 0) return { error: "오류 행이 있어 커밋하지 않았습니다.", issues: preview.issues };
  if (preview.rows.length === 0) return { error: "올릴 주문이 없습니다." };

  const result = await queueJob(
    admin,
    { kind: "orders", channel, fileName: file.name, rowCount: preview.rows.length, recordCount: preview.orders.length },
    preview.rows,
    { name: EVENTS.orderImportCommit, data: {} },
  );
  revalidatePath("/[locale]/admin/orders/import", "page");
  return result.jobId ? { ...result, message: `${preview.orders.length}건 커밋을 요청했습니다.` } : result;
}

/** 재고 업로드 미리보기 (ADM-INV-002) — 현재 마스터 재고와 비교한 변경분 */
export async function previewInventoryImport(
  _prev: InventoryPreviewState,
  formData: FormData,
): Promise<InventoryPreviewState> {
  const admin = await adminForAction("inventory");
  if ("error" in admin) return admin;

  const file = await readFile(formData);
  if (!file) return { error: "파일을 선택하세요." };

  const preview = previewInventoryCsv(file.text);
  if (preview.missingColumns.length > 0) {
    return { error: `필수 열이 없습니다: ${preview.missingColumns.join(", ")}` };
  }
  if (preview.issues.length > 0) return { issues: preview.issues };

  const current = await currentQuantities(preview.rows);
  const changed = preview.rows
    .map((row) => ({ sku: row.sku, name: row.name, before: current.get(row.sku) ?? null, after: row.quantity }))
    .filter((row) => row.before !== row.after);
  return { changed, unchanged: preview.rows.length - changed.length };
}

async function currentQuantities(rows: InventoryCsvRow[]) {
  const supabase = await createClient();
  const map = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 500) {
    const { data } = await supabase
      .from("inventory_items")
      .select("sku, quantity")
      .in("sku", rows.slice(i, i + 500).map((row) => row.sku));
    for (const item of data ?? []) map.set(item.sku as string, item.quantity as number);
  }
  return map;
}

/** 재고 업로드 커밋 — 변경된 SKU 만 반영·push 한다. */
export async function submitInventoryImport(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const admin = await adminForAction("inventory");
  if ("error" in admin) return admin;

  const file = await readFile(formData);
  if (!file) return { error: "파일을 선택하세요." };

  const preview = previewInventoryCsv(file.text);
  if (preview.missingColumns.length > 0 || preview.issues.length > 0) {
    return { error: "파일 검증에 실패했습니다. 미리보기를 다시 확인하세요.", issues: preview.issues };
  }

  const current = await currentQuantities(preview.rows);
  // before = 커밋 요청 시점의 수량. 잡은 덮어쓰지 않고 (업로드값 − before) 만큼만 반영한다 (0017_inventory_delta).
  const changed = preview.rows
    .filter((row) => current.get(row.sku) !== row.quantity)
    .map((row) => ({ ...row, before: current.get(row.sku) ?? null }));
  if (changed.length === 0) return { message: "바뀐 재고가 없습니다." };

  const result = await queueJob(
    admin,
    { kind: "inventory", channel: null, fileName: file.name, rowCount: preview.rows.length, recordCount: changed.length },
    changed,
    { name: EVENTS.inventoryImportCommit, data: { actorId: admin.userId } },
  );
  revalidatePath("/[locale]/admin/inventory", "layout");
  return result.jobId ? { ...result, message: `${changed.length}개 SKU 반영을 요청했습니다.` } : result;
}
