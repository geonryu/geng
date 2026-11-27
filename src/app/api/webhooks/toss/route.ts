import { NextResponse } from "next/server";

import { webhookEventType, type WebhookBody } from "@/features/payments/service";
import { EVENTS, inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 토스페이먼츠 웹훅 수신 — 상점관리자 > 개발자센터 > 웹훅에 이 URL 을 등록한다.
 *
 * 여기서는 원문 저장 + Inngest 이벤트 발행만 하고 바로 200 을 돌려준다 (장시간 작업 금지, AGENTS.md §4).
 * 본문을 믿지 않는다: 잡이 토스 결제 조회 API 로 다시 읽은 결과로만 상태를 맞추고,
 * 가상계좌 입금 콜백은 저장해 둔 secret 과 일치할 때만 처리한다.
 */
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export async function POST(request: Request) {
  let body: WebhookBody;
  try {
    body = (await request.json()) as WebhookBody;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  // 토스 권장: 전송 시각과 수신 시각이 5분 넘게 차이 나면 처리하지 않는다.
  const sentAt = request.headers.get("tosspayments-webhook-transmission-time");
  if (sentAt) {
    const skew = Math.abs(Date.now() - Date.parse(sentAt));
    if (Number.isFinite(skew) && skew > MAX_CLOCK_SKEW_MS) {
      return NextResponse.json({ ok: true, ignored: "stale" });
    }
  }

  const type = webhookEventType(body);
  const data = (body.data ?? {}) as Record<string, unknown>;
  const paymentKey = typeof data.paymentKey === "string" ? data.paymentKey : null;
  const orderNo =
    typeof body.orderId === "string" ? body.orderId : typeof data.orderId === "string" ? data.orderId : null;

  const db = createAdminClient();
  const { data: saved, error } = await db
    .from("payment_webhook_events")
    .insert({ event_type: type, payment_key: paymentKey, order_no: orderNo, payload: body })
    .select("id")
    .single();

  // 저장이나 발행에 실패하면 5xx 로 돌려 토스가 다시 보내게 한다.
  if (error || !saved) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  try {
    await inngest.send({ name: EVENTS.tossWebhook, data: { eventId: saved.id } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
