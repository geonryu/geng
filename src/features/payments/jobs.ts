import { EVENTS, inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

import { processWebhookEvent, settleExpiredOrder, type WebhookBody } from "./service";

/**
 * 토스 웹훅 처리. 라우트는 원문을 저장하고 이 이벤트만 보낸다.
 * 처리는 결제 재조회 결과로만 상태를 맞추므로, 같은 웹훅이 여러 번 와도 결과가 같다.
 */
export const handleTossWebhook = inngest.createFunction(
  {
    id: "payments-toss-webhook",
    triggers: [{ event: EVENTS.tossWebhook }],
    retries: 5,
  },
  async ({ event, step }) => {
    const eventId = Number(event.data.eventId);

    const result = await step.run("process", async () => {
      const db = createAdminClient();
      const { data, error } = await db
        .from("payment_webhook_events")
        .select("payload, processed_at")
        .eq("id", eventId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return "event_not_found";
      if (data.processed_at) return "already_processed";

      const outcome = await processWebhookEvent(db, data.payload as WebhookBody);
      await db
        .from("payment_webhook_events")
        .update({ processed_at: new Date().toISOString(), result: outcome })
        .eq("id", eventId);
      return outcome;
    });

    return { eventId, result };
  },
);

/**
 * 결제 기한이 지난 주문 정리 (5분마다).
 * - 결제대기: 30분 결제 제한이 지나면 만료 → 재고 복원
 * - 입금대기: 가상계좌 입금 기한이 지나면 가상계좌 취소 → 만료 → 재고 복원
 * 토스를 한 건씩 재조회하므로 순서대로 처리한다.
 */
export const expireUnpaidOrders = inngest.createFunction(
  { id: "payments-expire-unpaid", triggers: [{ cron: "*/5 * * * *" }] },
  async ({ step }) => {
    const due = await step.run("find-due", async () => {
      // 결제창을 막 닫은 순간과 겹치지 않도록 2분 여유를 둔다.
      const cutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const { data, error } = await createAdminClient()
        .from("orders")
        .select("order_no")
        .in("status", ["pending_payment", "awaiting_deposit"])
        .lt("expires_at", cutoff)
        .order("expires_at")
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => row.order_no as string);
    });

    const results: Record<string, string> = {};
    for (const orderNo of due) {
      results[orderNo] = await step.run(`settle-${orderNo}`, () =>
        settleExpiredOrder(createAdminClient(), orderNo),
      );
    }
    return { count: due.length, results };
  },
);
