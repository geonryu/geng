"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { quoteClaimRefund, refundClaim } from "@/features/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 교환/반품 관리자 액션 (ADM-CLM-002).
 *  - 상태 전환은 set_claim_status() RPC 로만 (전이표는 DB 가 최종 판단).
 *  - 반품 환불은 features/payments 의 refundClaim() 으로만 — 토스 부분취소 → complete_claim_refund().
 *    여기서는 원장 · 환불 금액 컬럼을 직접 쓰지 않는다 (AGENTS.md §1).
 */
export type ClaimFormState = { error?: string; message?: string };

const RPC_MESSAGE: Record<string, string> = {
  claim_not_found: "교환/반품 건을 찾을 수 없습니다.",
  claim_transition_not_allowed: "현재 상태에서는 할 수 없는 처리입니다. 화면을 새로고침해주세요.",
  claim_not_return: "반품 건이 아닙니다.",
  claim_not_refundable: "회수 확인된 반품만 환불할 수 있습니다.",
  claim_refund_mismatch: "환불 견적과 실제 취소 금액이 다릅니다. 결제 내역을 확인해주세요.",
};

function rpcMessage(message: string) {
  const key = Object.keys(RPC_MESSAGE).find((code) => message.startsWith(code));
  return key ? RPC_MESSAGE[key] : `처리하지 못했습니다: ${message}`;
}

function revalidate() {
  revalidatePath("/[locale]/admin/claims", "layout");
  revalidatePath("/[locale]/admin/orders", "layout");
}

const statusSchema = z
  .object({
    claimId: z.uuid(),
    to: z.enum(["approved", "rejected", "collected", "completed"]),
    note: z.string().trim().max(500, "메모는 500자 이내로 입력해주세요."),
  })
  .refine((value) => value.to !== "rejected" || value.note.length > 0, {
    message: "거절 사유를 메모에 입력해주세요.",
  });

const STATUS_DONE: Record<string, string> = {
  approved: "승인했습니다.",
  rejected: "거절했습니다.",
  collected: "회수 확인했습니다.",
  completed: "교환 완료로 처리했습니다.",
};

/** 승인 · 거절 · 회수 확인 · 교환 완료(재발송). 반품 완료는 환불 실행으로만 된다. */
export async function changeClaimStatus(_prev: ClaimFormState, formData: FormData): Promise<ClaimFormState> {
  const admin = await adminForAction("orders");
  if ("error" in admin) return admin;

  const parsed = statusSchema.safeParse({
    claimId: formData.get("claimId"),
    to: formData.get("to"),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };
  const { claimId, to, note } = parsed.data;

  const db = createAdminClient();
  const { data: claim } = await db.from("claims").select("status, claim_type").eq("id", claimId).maybeSingle();
  if (!claim) return { error: RPC_MESSAGE.claim_not_found };
  if (to === "completed" && claim.claim_type !== "exchange") {
    return { error: "반품은 환불 실행으로 완료됩니다." };
  }

  const { error } = await db.rpc("set_claim_status", { p_claim_id: claimId, p_to: to, p_note: note || null });
  if (error) return { error: rpcMessage(error.message) };

  await writeAuditLog(admin, {
    action: "claim.status",
    targetType: "claim",
    targetId: claimId,
    changes: { from: claim.status, to, note: note || null },
  });
  revalidate();
  return { message: STATUS_DONE[to] };
}

const refundSchema = z.object({
  claimId: z.uuid(),
  restock: z.boolean(),
  expectedCash: z.coerce.number().int().min(0),
  confirm: z.literal(true, { error: "환불 금액 확인에 체크해주세요." }),
});

/**
 * 반품 환불 실행. 화면에 보였던 결제수단 환불액과 지금 견적이 다르면 실행하지 않는다
 * (그 사이 다른 반품이 끝났거나 적립금 잔액이 바뀐 경우 — 관리자가 다시 보고 실행한다).
 */
export async function executeClaimRefund(_prev: ClaimFormState, formData: FormData): Promise<ClaimFormState> {
  const admin = await adminForAction("orders");
  if ("error" in admin) return admin;

  const parsed = refundSchema.safeParse({
    claimId: formData.get("claimId"),
    restock: formData.get("restock") === "on",
    expectedCash: formData.get("expectedCash"),
    confirm: formData.get("confirm") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };
  const { claimId, restock, expectedCash } = parsed.data;

  const db = createAdminClient();
  const { data: claim } = await db.from("claims").select("status, claim_type, restock").eq("id", claimId).maybeSingle();
  if (!claim || claim.claim_type !== "return") return { error: "반품 건을 찾을 수 없습니다." };
  if (claim.status !== "collected") return { error: RPC_MESSAGE.claim_not_refundable };

  try {
    const quote = await quoteClaimRefund(db, claimId);
    if (quote.cashAmount !== expectedCash) {
      return { error: "환불 견적이 바뀌었습니다. 화면을 새로고침해 금액을 다시 확인해주세요." };
    }
  } catch (error) {
    return { error: rpcMessage(error instanceof Error ? error.message : String(error)) };
  }

  // 재입고 여부는 환불 확정(complete_claim_refund) 이 읽는 값이라 그 전에 맞춰 둔다.
  if (claim.restock !== restock) {
    const { error } = await db.from("claims").update({ restock }).eq("id", claimId).eq("status", "collected");
    if (error) return { error: `재입고 설정을 저장하지 못했습니다: ${error.message}` };
  }

  let result: Awaited<ReturnType<typeof refundClaim>>;
  try {
    result = await refundClaim(db, claimId, admin.userId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[claims] 환불 실패", claimId, message);
    return { error: `환불을 실행하지 못했습니다: ${message}` };
  }

  await writeAuditLog(admin, {
    action: result.ok ? "claim.refund" : "claim.refund_failed",
    targetType: "claim",
    targetId: claimId,
    changes: result.ok ? { restock, ...result.quote } : { restock, message: result.message },
  });
  revalidate();
  if (!result.ok) return { error: result.message };
  return { message: "환불을 완료했습니다." };
}
