import { NonRetriableError } from "inngest";

import { EVENTS, inngest } from "@/lib/inngest/client";
import { pushAdapterFor } from "@/lib/integrations";
import { ChannelPermanentError } from "@/lib/integrations/types";
import { createAdminClient } from "@/lib/supabase/admin";

async function finishRun(runId: number, status: "success" | "failed", message?: string) {
  await createAdminClient()
    .from("inventory_sync_runs")
    .update({ status, message: message ?? null, finished_at: new Date().toISOString() })
    .eq("id", runId);
}

/**
 * 재고 1건을 채널에 push (REQ003-02 · REQ005-03). 채널별 초당 1건으로 페이싱한다.
 * 실패 건은 /admin/channels/errors 에서 다시 보낼 수 있다 (같은 이벤트를 재발행).
 */
export const pushInventory = inngest.createFunction(
  {
    id: "channel-inventory-push",
    triggers: [{ event: EVENTS.inventoryPush }],
    throttle: { limit: 1, period: "1s", key: "event.data.channel" },
    retries: 3,
    onFailure: async ({ event, error }) => {
      await finishRun((event.data.event.data as { runId: number }).runId, "failed", error.message);
    },
  },
  async ({ event, step }) => {
    const { runId } = event.data as { runId: number };

    await step.run("push", async () => {
      const db = createAdminClient();
      const { data: run } = await db
        .from("inventory_sync_runs")
        .select("sku, channel, quantity")
        .eq("id", runId)
        .maybeSingle();
      if (!run) throw new NonRetriableError("동기화 기록이 없습니다");

      const { data: mapping } = await db
        .from("channel_skus")
        .select("external_product_id, external_variant_id")
        .eq("sku", run.sku)
        .eq("channel", run.channel)
        .maybeSingle();

      try {
        if (!mapping) throw new ChannelPermanentError("채널 SKU 매핑이 없습니다");
        await pushAdapterFor(run.channel as string).setStock(
          mapping.external_product_id as string,
          (mapping.external_variant_id as string | null) ?? null,
          run.quantity as number,
        );
      } catch (error) {
        if (error instanceof ChannelPermanentError) throw new NonRetriableError(error.message);
        throw error;
      }
    });

    await step.run("record", () => finishRun(runId, "success"));
  },
);
