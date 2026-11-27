import type { SupabaseClient } from "@supabase/supabase-js";

import type { OrderStatus } from "@/features/orders/state";
import {
  cancelPayment,
  confirmPayment,
  getPayment,
  getPaymentByOrderId,
  TossApiError,
  type TossPayment,
  type TossVirtualAccount,
} from "@/lib/integrations/pg/toss/client";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 결제 처리 — 금액 대조 · 결제 기록 · 상태 반영은 이 파일에서만 한다 (AGENTS.md §1·§5).
 *
 * 원칙
 *  - 결제 승인 전: successUrl 의 amount 가 서버 주문 금액과 다르면 승인을 호출하지 않는다.
 *  - 승인 후: 토스 응답 금액·주문번호가 다르면 즉시 전액 취소한다.
 *  - 상태 반영은 언제나 "토스에서 다시 읽은 결제 객체" 기준이다. 웹훅 본문은 신호일 뿐이다.
 *  - 쓰기는 service role, 상태 변경은 transition_order() RPC 로만.
 */

type Db = SupabaseClient;

type OrderRow = {
  id: string;
  order_no: string;
  member_id: string;
  status: OrderStatus;
  total_amount: number;
};

export type ConfirmOutcome =
  | { kind: "paid"; orderNo: string }
  | { kind: "awaiting_deposit"; orderNo: string; virtualAccount: TossVirtualAccount }
  | { kind: "failed"; code: string; message: string };

const ORDER_COLUMNS = "id, order_no, member_id, status, total_amount";

async function loadOrder(db: Db, orderNo: string): Promise<OrderRow | null> {
  const { data, error } = await db.from("orders").select(ORDER_COLUMNS).eq("order_no", orderNo).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as OrderRow | null) ?? null;
}

async function transition(
  db: Db,
  orderId: string,
  to: OrderStatus,
  reason: string,
  actor: "toss" | "system" = "toss",
) {
  const { error } = await db.rpc("transition_order", {
    p_order_id: orderId,
    p_to: to,
    p_actor: actor,
    p_reason: reason,
  });
  if (error) throw new TransitionError(error.message);
}

export class TransitionError extends Error {}

/** 토스 결제 객체 사본을 저장한다 (payment_key 기준 upsert — 같은 결제를 여러 번 받아도 한 행). */
export async function recordPayment(db: Db, orderId: string, payment: TossPayment, raw: Record<string, unknown>) {
  const row: Record<string, unknown> = {
    order_id: orderId,
    provider: "toss",
    payment_key: payment.paymentKey,
    method: payment.method,
    status: payment.status,
    approved_amount: payment.totalAmount,
    canceled_amount: Math.max(0, payment.totalAmount - payment.balanceAmount),
    virtual_account: payment.virtualAccount,
    approved_at: payment.approvedAt,
    raw,
  };
  // secret 은 승인 응답에만 온다. 재조회 응답으로 덮어 지우지 않는다.
  if (payment.secret) row.va_secret = payment.secret;

  const { error } = await db.from("payments").upsert(row, { onConflict: "payment_key" });
  if (error) throw new Error(error.message);
}

/**
 * 토스 결제 상태 → 주문 상태. 이미 같은 상태면 RPC 가 아무것도 하지 않는다(멱등).
 * 반환값은 사람이 봐야 하는 결과 요약이다 (웹훅 이벤트 result 컬럼에 남긴다).
 */
export async function reconcile(db: Db, order: OrderRow, payment: TossPayment): Promise<string> {
  if (payment.orderId !== order.order_no) {
    return `order_mismatch:${payment.orderId}`;
  }

  switch (payment.status) {
    case "DONE": {
      if (payment.totalAmount !== order.total_amount) {
        await refundAll(db, order, payment, "결제 금액 불일치 자동 취소");
        return "amount_mismatch_canceled";
      }
      try {
        await transition(db, order.id, "paid", `toss:${payment.method ?? "unknown"}`);
        return "paid";
      } catch (error) {
        // 주문이 이미 만료(재고 복원)된 뒤 승인된 경우 — 돈만 받고 물건을 못 주는 상태를 남기지 않는다.
        if (!(error instanceof TransitionError)) throw error;
        // 읽어 둔 상태가 오래됐을 수 있다 — 만료 잡과 엇갈린 경우를 다시 확인한다.
        const latest = await loadOrder(db, order.order_no);
        if (latest && (latest.status === "expired" || latest.status === "canceled")) {
          await refundAll(db, order, payment, "만료된 주문 승인 자동 취소");
          return "late_approval_canceled";
        }
        // 이미 결제완료 이후 단계(출고 준비 등)로 진행된 주문 — 같은 승인 신호가 다시 온 것
        if (latest && ["paid", "preparing", "shipped", "delivered"].includes(latest.status)) {
          return `noop:${latest.status}`;
        }
        throw error;
      }
    }
    case "WAITING_FOR_DEPOSIT": {
      await transition(db, order.id, "awaiting_deposit", "toss:가상계좌 발급");
      if (payment.virtualAccount?.dueDate) {
        const { error } = await db
          .from("orders")
          .update({ expires_at: payment.virtualAccount.dueDate })
          .eq("id", order.id);
        if (error) throw new Error(error.message);
      }
      return "awaiting_deposit";
    }
    case "CANCELED": {
      if (order.status === "paid") {
        await transition(db, order.id, "canceled", "toss:결제 취소");
        return "canceled";
      }
      if (order.status === "pending_payment" || order.status === "awaiting_deposit") {
        await transition(db, order.id, "expired", "toss:입금 전 취소");
        return "expired";
      }
      return `noop:${order.status}`;
    }
    case "EXPIRED":
    case "ABORTED": {
      if (order.status === "pending_payment" || order.status === "awaiting_deposit") {
        await transition(db, order.id, "expired", `toss:${payment.status}`);
        return "expired";
      }
      return `noop:${order.status}`;
    }
    case "PARTIAL_CANCELED":
      // 부분 취소는 교환·반품 흐름에서 다룬다. 기록만 남기고 상태는 바꾸지 않는다.
      return "partial_canceled_recorded";
    default:
      return `noop:${payment.status}`;
  }
}

async function refundAll(db: Db, order: OrderRow, payment: TossPayment, reason: string) {
  const { payment: canceled, raw } = await cancelPayment(payment.paymentKey, {
    reason,
    idempotencyKey: `auto-cancel-${order.order_no}`,
  });
  await recordPayment(db, order.id, canceled, raw);
}

/**
 * successUrl 처리. 회원 본인 주문만, pending_payment 일 때만 승인한다.
 * 같은 URL 새로고침 등으로 다시 오면 이미 처리된 결과를 그대로 돌려준다.
 */
export async function confirmOrderPayment(input: {
  memberId: string;
  orderNo: string;
  paymentKey: string;
  amount: number;
}): Promise<ConfirmOutcome> {
  const db = createAdminClient();
  const order = await loadOrder(db, input.orderNo);
  if (!order || order.member_id !== input.memberId) {
    return { kind: "failed", code: "ORDER_NOT_FOUND", message: "주문을 찾을 수 없습니다." };
  }

  if (order.status !== "pending_payment") {
    return alreadyProcessed(db, order);
  }

  // ① 승인 전 금액 대조 — 다르면 승인하지 않는다 (돈이 움직이지 않는다).
  if (!Number.isInteger(input.amount) || input.amount !== order.total_amount) {
    return { kind: "failed", code: "AMOUNT_MISMATCH", message: "결제 금액이 주문 금액과 일치하지 않습니다." };
  }

  let confirmed: { payment: TossPayment; raw: Record<string, unknown> };
  try {
    confirmed = await confirmPayment({
      paymentKey: input.paymentKey,
      orderId: order.order_no,
      amount: order.total_amount,
    });
  } catch (error) {
    if (error instanceof TossApiError && error.code === "ALREADY_PROCESSED_PAYMENT") {
      confirmed = await getPayment(input.paymentKey);
    } else if (error instanceof TossApiError) {
      return { kind: "failed", code: error.code, message: error.message };
    } else {
      throw error;
    }
  }

  // ② 승인 응답 대조 — 다른 주문의 결제이거나 금액이 다르면 즉시 취소
  const { payment, raw } = confirmed;
  if (payment.orderId !== order.order_no || payment.totalAmount !== order.total_amount) {
    await recordPayment(db, order.id, payment, raw);
    await refundAll(db, order, payment, "승인 응답 불일치 자동 취소");
    return { kind: "failed", code: "AMOUNT_MISMATCH", message: "결제 정보가 주문과 일치하지 않아 취소했습니다." };
  }

  await recordPayment(db, order.id, payment, raw);
  const result = await reconcile(db, order, payment);

  if (result === "paid") return { kind: "paid", orderNo: order.order_no };
  if (result === "awaiting_deposit" && payment.virtualAccount) {
    return { kind: "awaiting_deposit", orderNo: order.order_no, virtualAccount: payment.virtualAccount };
  }
  return { kind: "failed", code: "PAYMENT_NOT_COMPLETED", message: "결제가 완료되지 않았습니다." };
}

async function alreadyProcessed(db: Db, order: OrderRow): Promise<ConfirmOutcome> {
  if (order.status === "awaiting_deposit") {
    const { data } = await db
      .from("payments")
      .select("virtual_account")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const va = data?.virtual_account as TossVirtualAccount | null | undefined;
    if (va) return { kind: "awaiting_deposit", orderNo: order.order_no, virtualAccount: va };
  }
  if (["paid", "preparing", "shipped", "delivered"].includes(order.status)) {
    return { kind: "paid", orderNo: order.order_no };
  }
  return { kind: "failed", code: "ORDER_NOT_PAYABLE", message: "결제할 수 없는 주문입니다. 주문 시간이 지났을 수 있습니다." };
}

// ── 웹훅 ────────────────────────────────────────────────────────────────────

export type WebhookBody = Record<string, unknown>;

export function webhookEventType(body: WebhookBody): string {
  if (typeof body.eventType === "string") return body.eventType;
  // 가상계좌 입금 콜백은 eventType 없이 평평한 본문으로 온다 (secret · status · orderId)
  if (typeof body.secret === "string" && typeof body.orderId === "string") return "DEPOSIT_CALLBACK";
  return "UNKNOWN";
}

/** 길이가 달라도 시간 차이로 정보가 새지 않게 비교한다. */
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** 저장된 웹훅 이벤트 하나를 처리한다 (Inngest 잡에서 호출). 결과 요약을 돌려준다. */
export async function processWebhookEvent(db: Db, body: WebhookBody): Promise<string> {
  const type = webhookEventType(body);

  if (type === "DEPOSIT_CALLBACK") {
    const orderNo = String(body.orderId);
    const order = await loadOrder(db, orderNo);
    if (!order) return "order_not_found";

    const { data: stored } = await db
      .from("payments")
      .select("va_secret")
      .eq("order_id", order.id)
      .not("va_secret", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!stored?.va_secret || !safeEqual(String(body.secret), String(stored.va_secret))) {
      return "secret_mismatch";
    }

    const { payment, raw } = await getPaymentByOrderId(orderNo);
    await recordPayment(db, order.id, payment, raw);
    return reconcile(db, order, payment);
  }

  if (type === "PAYMENT_STATUS_CHANGED") {
    const data = (body.data ?? {}) as Record<string, unknown>;
    if (typeof data.paymentKey !== "string") return "no_payment_key";

    const { payment, raw } = await getPayment(data.paymentKey);
    const order = await loadOrder(db, payment.orderId);
    if (!order) return "order_not_found";
    await recordPayment(db, order.id, payment, raw);
    return reconcile(db, order, payment);
  }

  return `ignored:${type}`;
}

// ── 만료 ────────────────────────────────────────────────────────────────────

/**
 * 기한이 지난 결제대기·입금대기 주문 하나를 정리한다.
 * 토스에 결제가 있는지 먼저 다시 읽는다 — 승인은 됐는데 우리 기록이 실패한 경우를 살린다.
 */
export async function settleExpiredOrder(db: Db, orderNo: string): Promise<string> {
  const order = await loadOrder(db, orderNo);
  if (!order) return "order_not_found";
  if (order.status !== "pending_payment" && order.status !== "awaiting_deposit") {
    return `noop:${order.status}`;
  }

  let found: { payment: TossPayment; raw: Record<string, unknown> } | null = null;
  try {
    found = await getPaymentByOrderId(order.order_no);
  } catch (error) {
    if (!(error instanceof TossApiError && error.httpStatus === 404)) throw error;
  }

  if (found) {
    await recordPayment(db, order.id, found.payment, found.raw);
    if (found.payment.status === "WAITING_FOR_DEPOSIT") {
      // 입금 기한이 지났는데 아직 대기 중이면 발급한 가상계좌를 취소한다.
      const canceled = await cancelPayment(found.payment.paymentKey, {
        reason: "입금 기한 경과",
        idempotencyKey: `expire-${order.order_no}`,
      });
      await recordPayment(db, order.id, canceled.payment, canceled.raw);
      await transition(db, order.id, "expired", "입금 기한 경과", "system");
      return "deposit_expired";
    }
    if (found.payment.status !== "READY" && found.payment.status !== "IN_PROGRESS") {
      return reconcile(db, order, found.payment);
    }
  }

  await transition(db, order.id, "expired", "결제 시간 경과", "system");
  return "expired";
}

// ── 취소 (출고 전) ─────────────────────────────────────────────────────────

export type CancelOutcome = { ok: true; status: OrderStatus } | { ok: false; message: string };

/**
 * 출고 전 주문 취소. 소유권·권한 확인은 호출부(회원/관리자 액션)가 끝낸 뒤 부른다.
 * - 결제대기: 결제가 없으니 만료로 닫는다.
 * - 입금대기: 발급한 가상계좌를 취소하고 만료로 닫는다.
 * - 결제완료: 토스 전액 취소 → 취소완료. 가상계좌로 입금된 결제는 환불 계좌가 필요하다.
 * 재고 복원은 transition_order() 가 한다.
 */
export async function cancelOrderPayment(
  db: Db,
  orderNo: string,
  input: {
    actor: "member" | "admin";
    actorId: string;
    reason: string;
    refundAccount?: { bank: string; accountNumber: string; holderName: string };
  },
): Promise<CancelOutcome> {
  const order = await loadOrder(db, orderNo);
  if (!order) return { ok: false, message: "주문을 찾을 수 없습니다." };

  const move = async (to: OrderStatus) => {
    const { error } = await db.rpc("transition_order", {
      p_order_id: order.id,
      p_to: to,
      p_actor: input.actor,
      p_reason: input.reason,
      p_actor_id: input.actorId,
    });
    if (error) throw new TransitionError(error.message);
  };

  const { data: paymentRow } = await db
    .from("payments")
    .select("payment_key, method, status")
    .eq("order_id", order.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (order.status === "pending_payment") {
    await move("expired");
    return { ok: true, status: "expired" };
  }

  if (order.status === "awaiting_deposit" || order.status === "paid") {
    if (!paymentRow) return { ok: false, message: "결제 정보를 찾을 수 없습니다. 고객센터로 문의해주세요." };

    const depositedVirtualAccount = order.status === "paid" && paymentRow.method === "가상계좌";
    if (depositedVirtualAccount && !input.refundAccount) {
      return { ok: false, message: "가상계좌로 결제한 주문은 환불받을 계좌가 필요합니다." };
    }

    try {
      const canceled = await cancelPayment(String(paymentRow.payment_key), {
        reason: input.reason,
        idempotencyKey: `cancel-${order.order_no}`,
        // 환불 계좌는 토스에 그대로 넘기고 저장하지 않는다.
        refundReceiveAccount: depositedVirtualAccount ? input.refundAccount : undefined,
      });
      await recordPayment(db, order.id, canceled.payment, canceled.raw);
    } catch (error) {
      if (error instanceof TossApiError) return { ok: false, message: error.message };
      throw error;
    }

    const to: OrderStatus = order.status === "paid" ? "canceled" : "expired";
    await move(to);
    return { ok: true, status: to };
  }

  return { ok: false, message: "출고 준비가 시작된 주문은 취소할 수 없습니다. 반품으로 접수해주세요." };
}

// ── 반품 환불 (부분취소) ──────────────────────────────────────────────────────

export type ClaimRefundQuote = {
  itemsAmount: number;
  couponShare: number;
  shippingDeduction: number;
  cashAmount: number;
  pointsRestore: number;
  pointsRevoke: number;
  revokeShortage: number;
};

export async function quoteClaimRefund(db: Db, claimId: string): Promise<ClaimRefundQuote> {
  const { data, error } = await db.rpc("quote_claim_refund", { p_claim_id: claimId });
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, number>;
  return {
    itemsAmount: row.items_amount,
    couponShare: row.coupon_share,
    shippingDeduction: row.shipping_deduction,
    cashAmount: row.cash_amount,
    pointsRestore: row.points_restore,
    pointsRevoke: row.points_revoke,
    revokeShortage: row.revoke_shortage,
  };
}

/**
 * 회수 확인(collected)된 반품의 환불 실행.
 * 1) 견적(quote_claim_refund) → 2) 토스 부분취소(견적의 결제수단 환불액) → 3) complete_claim_refund 로 장부 확정.
 * 토스 취소가 실패하면 장부를 건드리지 않는다. 취소는 됐는데 3)이 실패하면 같은 멱등키로 다시 실행해 이어 간다.
 */
export async function refundClaim(
  db: Db,
  claimId: string,
  actorId: string,
): Promise<{ ok: true; quote: ClaimRefundQuote } | { ok: false; message: string }> {
  const { data: claim } = await db
    .from("claims")
    .select("id, status, claim_type, order_id, refund_bank, refund_account_number, refund_holder_name")
    .eq("id", claimId)
    .maybeSingle();
  if (!claim || claim.claim_type !== "return") return { ok: false, message: "반품 건을 찾을 수 없습니다." };
  if (claim.status !== "collected") return { ok: false, message: "회수 확인된 반품만 환불할 수 있습니다." };

  // 결제수단 환불액을 클레임에 고정한다 (처음 한 번). 재시도는 같은 금액 · 같은 멱등키로 토스에 요청된다.
  const { data: fixedCash, error: beginError } = await db.rpc("begin_claim_refund", { p_claim_id: claimId });
  if (beginError) return { ok: false, message: beginError.message };
  const quote = await quoteClaimRefund(db, claimId);
  if (quote.cashAmount !== Number(fixedCash)) {
    return { ok: false, message: "환불 금액이 확정값과 다릅니다. 관리자 확인이 필요합니다." };
  }

  if (quote.cashAmount > 0) {
    const { data: paymentRow } = await db
      .from("payments")
      .select("payment_key, method")
      .eq("order_id", claim.order_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!paymentRow) return { ok: false, message: "결제 정보를 찾을 수 없습니다." };

    const virtualAccount = paymentRow.method === "가상계좌";
    if (virtualAccount && !(claim.refund_bank && claim.refund_account_number && claim.refund_holder_name)) {
      return { ok: false, message: "가상계좌 결제 건은 환불 계좌가 필요합니다." };
    }

    try {
      const canceled = await cancelPayment(String(paymentRow.payment_key), {
        reason: "반품 환불",
        cancelAmount: quote.cashAmount,
        idempotencyKey: `claim-${claimId}`,
        refundReceiveAccount: virtualAccount
          ? {
              bank: String(claim.refund_bank),
              accountNumber: String(claim.refund_account_number),
              holderName: String(claim.refund_holder_name),
            }
          : undefined,
      });
      await recordPayment(db, String(claim.order_id), canceled.payment, canceled.raw);
    } catch (error) {
      if (error instanceof TossApiError) return { ok: false, message: `토스 환불 실패: ${error.message}` };
      throw error;
    }
  }

  const { error } = await db.rpc("complete_claim_refund", {
    p_claim_id: claimId,
    p_cash_canceled: quote.cashAmount,
    p_actor: actorId,
  });
  if (error) {
    return { ok: false, message: `환불은 처리됐지만 장부 확정에 실패했습니다. 다시 실행해주세요. (${error.message})` };
  }
  return { ok: true, quote };
}
