import { NonRetriableError } from "inngest";

import { EVENTS, inngest } from "@/lib/inngest/client";
import { hasPushAdapter, pushAdapterFor } from "@/lib/integrations";
import { ChannelPermanentError, type ProductDisplayStatus } from "@/lib/integrations/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 예약 실행 (REQ003-03). 5분마다 도래한 예약을 집어 상태만 바꾼다.
 *
 * 1. pending → running 으로 원자적으로 집는다 (중복 실행 방지).
 * 2. 내 DB 반영: 드래프트 상품은 products.status, 배너는 banners.is_active.
 *    미러 상품은 채널이 원본이라 건드리지 않는다 (AGENTS.md §1 단방향).
 * 3. 채널마다 push 이벤트를 보낸다. push 함수가 채널 키로 초당 1건 페이싱한다.
 * 4. 실행 기록(schedule_runs)이 다 모이면 예약 상태를 done / partial / failed 로 닫는다.
 */
export const runDueSchedules = inngest.createFunction(
  { id: "schedules-run-due", triggers: [{ cron: "*/5 * * * *" }] },
  async ({ step }) => {
    const claimed = await step.run("claim-due", async () => {
      const { data, error } = await createAdminClient()
        .from("schedules")
        .update({ status: "running" })
        .eq("status", "pending")
        .lte("run_at", new Date().toISOString())
        .select("id, target_type, product_id, banner_id, product_status, banner_active, channels");
      if (error) throw new Error(error.message);
      return data ?? [];
    });

    for (const schedule of claimed) {
      await step.run(`apply-own-${schedule.id}`, () => applyOwn(schedule));

      const channels = (schedule.channels as string[]) ?? [];
      if (schedule.target_type === "product" && channels.length > 0) {
        await step.sendEvent(
          `push-${schedule.id}`,
          channels.map((channel) => ({
            name: EVENTS.productStatusPush,
            data: {
              scheduleId: schedule.id as string,
              productId: schedule.product_id as string,
              status: schedule.product_status as ProductDisplayStatus,
              channel,
            },
          })),
        );
      }
      await step.run(`finalize-${schedule.id}`, () => finalizeSchedule(schedule.id));
    }

    return { claimed: claimed.length };
  },
);

type ClaimedSchedule = {
  id: string;
  target_type: string;
  product_id: string | null;
  banner_id: string | null;
  product_status: string | null;
  banner_active: boolean | null;
};

async function applyOwn(schedule: ClaimedSchedule) {
  const db = createAdminClient();
  let status: "success" | "skipped" | "failed" = "success";
  let message: string | null = null;

  if (schedule.target_type === "banner") {
    const { error } = await db
      .from("banners")
      .update({ is_active: schedule.banner_active })
      .eq("id", schedule.banner_id);
    if (error) [status, message] = ["failed", error.message];
  } else {
    const { data: product } = await db
      .from("products")
      .select("source")
      .eq("id", schedule.product_id)
      .maybeSingle();
    if (!product) {
      [status, message] = ["failed", "상품이 없습니다"];
    } else if (product.source === "mirror") {
      [status, message] = ["skipped", "미러 상품은 채널 반영만 합니다"];
    } else {
      const { error } = await db
        .from("products")
        .update({ status: schedule.product_status })
        .eq("id", schedule.product_id);
      if (error) [status, message] = ["failed", error.message];
    }
  }

  await db.from("schedule_runs").insert({ schedule_id: schedule.id, channel: null, status, message });
}

/** 기록이 기대 개수(내 DB 1 + 채널 수)만큼 모였으면 예약을 닫는다. */
export async function finalizeSchedule(scheduleId: string) {
  const db = createAdminClient();
  const [{ data: schedule }, { data: runs }] = await Promise.all([
    db.from("schedules").select("channels, target_type").eq("id", scheduleId).maybeSingle(),
    // 재시도 기록이 뒤에 쌓이므로 시간순으로 읽어 채널마다 마지막 결과만 본다.
    db.from("schedule_runs").select("channel, status").eq("schedule_id", scheduleId).order("attempted_at"),
  ]);
  if (!schedule || !runs) return;

  const channels = schedule.target_type === "product" ? (schedule.channels as string[]) : [];
  const latest = new Map<string, string>();
  for (const run of runs) latest.set(run.channel ?? "own", run.status);
  if (latest.size < channels.length + 1) return; // 아직 push 진행 중

  const results = [...latest.values()];
  const failed = results.filter((s) => s === "failed").length;
  const next = failed === 0 ? "done" : failed === results.length ? "failed" : "partial";

  await db
    .from("schedules")
    .update({ status: next, executed_at: new Date().toISOString() })
    .eq("id", scheduleId);
}

/** 상품 상태를 채널 하나에 반영. 카페24 버킷을 넘지 않도록 채널별 초당 1건. */
export const pushProductStatus = inngest.createFunction(
  {
    id: "channel-product-status-push",
    triggers: [{ event: EVENTS.productStatusPush }],
    throttle: { limit: 1, period: "1s", key: "event.data.channel" },
    retries: 3,
    onFailure: async ({ event, error }) => {
      const data = event.data.event.data as { scheduleId: string; channel: string };
      await createAdminClient().from("schedule_runs").insert({
        schedule_id: data.scheduleId,
        channel: data.channel,
        status: "failed",
        message: error.message,
      });
      await finalizeSchedule(data.scheduleId);
    },
  },
  async ({ event, step }) => {
    const { scheduleId, productId, status, channel } = event.data as {
      scheduleId: string;
      productId: string;
      status: ProductDisplayStatus;
      channel: string;
    };

    await step.run("push", async () => {
      try {
        if (!hasPushAdapter(channel)) {
          throw new ChannelPermanentError(`${channel} 은(는) API 채널이 아닙니다. CSV 채널은 예약 시각에 직접 반영하세요.`);
        }
        const externalId = await externalProductId(productId, channel);
        await pushAdapterFor(channel).setProductStatus(externalId, status);
      } catch (error) {
        if (error instanceof ChannelPermanentError) throw new NonRetriableError(error.message);
        throw error;
      }
    });

    await step.run("record", async () => {
      await createAdminClient()
        .from("schedule_runs")
        .insert({ schedule_id: scheduleId, channel, status: "success" });
      await finalizeSchedule(scheduleId);
    });
  },
);

/** 상품 → 채널 상품번호. 미러면 상품 자체에, 드래프트면 SKU 매핑에서 찾는다. */
async function externalProductId(productId: string, channel: string) {
  const db = createAdminClient();
  const { data: product } = await db
    .from("products")
    .select("external_channel, external_product_id")
    .eq("id", productId)
    .maybeSingle();
  if (product?.external_channel === channel && product.external_product_id) {
    return product.external_product_id as string;
  }

  const { data: mapped } = await db
    .from("channel_skus")
    .select("external_product_id, inventory_items!inner(product_id)")
    .eq("channel", channel)
    .eq("inventory_items.product_id", productId)
    .limit(1)
    .maybeSingle();
  if (mapped?.external_product_id) return mapped.external_product_id as string;

  throw new ChannelPermanentError("채널 상품 매핑이 없습니다 (채널 SKU 매핑 확인).");
}
