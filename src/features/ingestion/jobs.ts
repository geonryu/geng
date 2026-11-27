import { EVENTS, inngest } from "@/lib/inngest/client";
import { hasPushAdapter } from "@/lib/integrations";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrderCsvRow } from "@/features/ingestion/order-csv";
import type { InventoryCsvRow } from "@/features/ingestion/inventory-csv";

const CHUNK = 500;

function chunks<T>(items: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

async function loadRows<T>(jobId: string): Promise<T[]> {
  const db = createAdminClient();
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("ingestion_job_rows")
      .select("payload")
      .eq("job_id", jobId)
      .order("line")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []).map((row) => row.payload as T));
    if (!data || data.length < 1000) return rows;
  }
}

async function markFailed(jobId: string, message: string) {
  await createAdminClient()
    .from("ingestion_jobs")
    .update({ status: "failed", error: message, finished_at: new Date().toISOString() })
    .eq("id", jobId);
}

/**
 * 주문 CSV 커밋 (REQ001-01 · REQ001-05). 멱등키 (channel, external_order_no) 로 업서트하고,
 * 주문 상품은 해당 주문 것을 지운 뒤 다시 넣는다 — 같은 파일을 다시 올려도 결과가 같다.
 * unified_orders 는 service role 만 쓸 수 있다 (0004 트리거).
 */
export const commitOrderImport = inngest.createFunction(
  {
    id: "ingestion-orders-commit",
    triggers: [{ event: EVENTS.orderImportCommit }],
    retries: 2,
    onFailure: async ({ event, error }) => {
      await markFailed((event.data.event.data as { jobId: string }).jobId, error.message);
    },
  },
  async ({ event, step }) => {
    const { jobId } = event.data as { jobId: string };

    const job = await step.run("start", async () => {
      const { data, error } = await createAdminClient()
        .from("ingestion_jobs")
        .update({ status: "committing" })
        .eq("id", jobId)
        .eq("status", "queued")
        .select("channel")
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    });
    if (!job) return { skipped: "이미 처리된 작업" };

    return step.run("upsert", async () => {
      const db = createAdminClient();
      const rows = await loadRows<OrderCsvRow>(jobId);
      const channel = job.channel as string;

      const orders = new Map<string, OrderCsvRow[]>();
      for (const row of rows) {
        orders.set(row.externalOrderNo, [...(orders.get(row.externalOrderNo) ?? []), row]);
      }
      const keys = [...orders.keys()];

      let existing = 0;
      for (const part of chunks(keys)) {
        const { count } = await db
          .from("unified_orders")
          .select("id", { count: "exact", head: true })
          .eq("channel", channel)
          .in("external_order_no", part);
        existing += count ?? 0;
      }

      for (const part of chunks(keys)) {
        const { data: upserted, error } = await db
          .from("unified_orders")
          .upsert(
            part.map((key) => {
              const first = orders.get(key)![0];
              return {
                channel,
                external_order_no: key,
                orderer_name: first.ordererName || null,
                ordered_at: new Date(first.orderedAt).toISOString(),
                status: first.status,
                total_amount: first.totalAmount,
                synced_at: new Date().toISOString(),
              };
            }),
            { onConflict: "channel,external_order_no" },
          )
          .select("id, external_order_no");
        if (error) throw new Error(error.message);

        const ids = (upserted ?? []).map((order) => order.id as string);
        const { error: deleteError } = await db.from("unified_order_items").delete().in("order_id", ids);
        if (deleteError) throw new Error(deleteError.message);

        const items = (upserted ?? []).flatMap((order) =>
          orders.get(order.external_order_no as string)!.map((row) => ({
            order_id: order.id,
            product_name: row.productName,
            option_label: row.optionLabel || null,
            quantity: row.quantity,
            unit_amount: row.unitAmount,
          })),
        );
        const { error: itemError } = await db.from("unified_order_items").insert(items);
        if (itemError) throw new Error(itemError.message);
      }

      await db
        .from("ingestion_jobs")
        .update({
          status: "committed",
          inserted_count: keys.length - existing,
          updated_count: existing,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);

      return { orders: keys.length, updated: existing };
    });
  },
);

/**
 * 재고 업로드 커밋 (REQ003-02). 마스터 재고를 업서트한 뒤, API 채널에 매핑된 SKU 마다
 * push 기록을 만들고 이벤트를 보낸다. CSV 채널은 /admin/inventory/export 로 내려받는다.
 */
export const commitInventoryImport = inngest.createFunction(
  {
    id: "ingestion-inventory-commit",
    triggers: [{ event: EVENTS.inventoryImportCommit }],
    retries: 2,
    onFailure: async ({ event, error }) => {
      await markFailed((event.data.event.data as { jobId: string }).jobId, error.message);
    },
  },
  async ({ event, step }) => {
    const { jobId, actorId } = event.data as { jobId: string; actorId: string };

    const started = await step.run("start", async () => {
      const { data } = await createAdminClient()
        .from("ingestion_jobs")
        .update({ status: "committing" })
        .eq("id", jobId)
        .eq("status", "queued")
        .select("id")
        .maybeSingle();
      return Boolean(data);
    });
    if (!started) return { skipped: "이미 처리된 작업" };

    const runIds = await step.run("upsert-and-queue", async () => {
      const db = createAdminClient();
      const rows = await loadRows<InventoryCsvRow & { before?: number | null }>(jobId);
      const skus = rows.map((row) => row.sku);

      let existing = 0;
      for (const part of chunks(skus)) {
        const { count } = await db
          .from("inventory_items")
          .select("sku", { count: "exact", head: true })
          .in("sku", part);
        existing += count ?? 0;
      }

      // 덮어쓰기 대신 변화량 반영 — 업로드 요청 이후 주문 차감 · 취소 복원을 보존한다 (0017_inventory_delta).
      for (const part of chunks(rows)) {
        const { error } = await db.rpc("apply_inventory_upload", {
          p_rows: part.map((row) => ({ sku: row.sku, name: row.name, quantity: row.quantity, before: row.before ?? null })),
          p_actor: actorId,
        });
        if (error) throw new Error(error.message);
      }

      // 채널에는 변화량 반영 후의 실제 수량을 보낸다
      const quantities = new Map<string, number>();
      for (const part of chunks(skus)) {
        const { data: items, error } = await db.from("inventory_items").select("sku, quantity").in("sku", part);
        if (error) throw new Error(error.message);
        for (const item of items ?? []) quantities.set(item.sku as string, item.quantity as number);
      }
      const ids: number[] = [];
      for (const part of chunks(skus)) {
        const { data: mappings, error } = await db
          .from("channel_skus")
          .select("sku, channel")
          .in("sku", part);
        if (error) throw new Error(error.message);

        const runs = (mappings ?? [])
          .filter((mapping) => hasPushAdapter(mapping.channel as string))
          .map((mapping) => ({
            sku: mapping.sku,
            channel: mapping.channel,
            quantity: quantities.get(mapping.sku as string)!,
            status: "queued",
            job_id: jobId,
          }));
        if (runs.length === 0) continue;
        const { data: inserted, error: runError } = await db
          .from("inventory_sync_runs")
          .insert(runs)
          .select("id");
        if (runError) throw new Error(runError.message);
        ids.push(...(inserted ?? []).map((run) => run.id as number));
      }

      await db
        .from("ingestion_jobs")
        .update({
          status: "committed",
          inserted_count: skus.length - existing,
          updated_count: existing,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
      return ids;
    });

    for (let i = 0; i < runIds.length; i += CHUNK) {
      await step.sendEvent(
        `push-${i}`,
        runIds.slice(i, i + CHUNK).map((runId) => ({ name: EVENTS.inventoryPush, data: { runId } })),
      );
    }
    return { pushes: runIds.length };
  },
);
