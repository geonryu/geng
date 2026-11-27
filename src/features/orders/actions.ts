"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { ADMIN_FORWARD, isOrderStatus } from "@/features/orders/state";
import { isBankCode } from "@/features/payments/banks";
import { cancelOrderPayment } from "@/features/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 자사몰 주문 액션. 소유권·권한을 여기서 확인한 뒤 service role 로 넘긴다.
 * 상태 전이는 transition_order(), 결제 취소는 features/payments 에서만 한다.
 */
export type OrderActionResult = { ok: true; message: string } | { ok: false; message: string };

const refundAccountSchema = z.object({
  bank: z.string().refine(isBankCode, "은행을 선택해주세요."),
  accountNumber: z
    .string()
    .transform((value) => value.replace(/[^0-9]/g, ""))
    .pipe(z.string().min(8, "계좌번호를 확인해주세요.").max(20, "계좌번호를 확인해주세요.")),
  holderName: z.string().trim().min(1, "예금주를 입력해주세요.").max(40),
});

const cancelSchema = z.object({
  orderNo: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  refundAccount: refundAccountSchema.optional(),
});

/** 회원 본인 주문 취소 (출고 준비 전까지). */
export async function cancelMyOrder(input: z.input<typeof cancelSchema>): Promise<OrderActionResult> {
  const member = await getCurrentMember();
  if (!member) return { ok: false, message: "로그인이 필요합니다." };

  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };

  const db = createAdminClient();
  const { data: order } = await db
    .from("orders")
    .select("member_id")
    .eq("order_no", parsed.data.orderNo)
    .maybeSingle();
  if (!order || order.member_id !== member.id) return { ok: false, message: "주문을 찾을 수 없습니다." };

  const result = await cancelOrderPayment(db, parsed.data.orderNo, {
    actor: "member",
    actorId: member.id,
    reason: "고객 요청 취소",
    refundAccount: parsed.data.refundAccount,
  });
  if (!result.ok) return result;

  revalidatePath("/[locale]/mypage/orders", "layout");
  return { ok: true, message: "주문이 취소되었습니다." };
}

const adminSchema = z.object({ orderId: z.uuid() });

/** 관리자: 출고 진행 단계를 한 칸 넘긴다 (결제완료 → 상품준비중 → 배송중 → 배송완료). Pasto 연동 전 수동 운영용. */
export async function advanceOrder(formData: FormData): Promise<void> {
  const admin = await adminForAction("orders");
  if ("error" in admin) return;
  const parsed = adminSchema.safeParse({ orderId: formData.get("orderId") });
  if (!parsed.success) return;

  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("status, order_no").eq("id", parsed.data.orderId).maybeSingle();
  if (!order || !isOrderStatus(order.status)) return;
  const next = ADMIN_FORWARD[order.status];
  if (!next) return;

  const { error } = await db.rpc("transition_order", {
    p_order_id: parsed.data.orderId,
    p_to: next,
    p_actor: "admin",
    p_reason: "관리자 수동 전환",
    p_actor_id: admin.userId,
  });
  if (error) {
    console.error("[orders] 전환 실패", order.order_no, error.message);
    return;
  }
  await writeAuditLog(admin, {
    action: "order.transition",
    targetType: "order",
    targetId: order.order_no,
    changes: { from: order.status, to: next },
  });
  revalidatePath("/[locale]/admin/orders", "layout");
}

/** 관리자: 출고 전 주문 취소 (결제 전액 취소). 가상계좌 입금분은 회원 화면에서 환불 계좌를 받아 취소한다. */
export async function adminCancelOrder(formData: FormData): Promise<void> {
  const admin = await adminForAction("orders");
  if ("error" in admin) return;
  const parsed = adminSchema.safeParse({ orderId: formData.get("orderId") });
  if (!parsed.success) return;

  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("order_no, status").eq("id", parsed.data.orderId).maybeSingle();
  if (!order) return;

  const result = await cancelOrderPayment(db, order.order_no, {
    actor: "admin",
    actorId: admin.userId,
    reason: "관리자 취소",
  });
  if (!result.ok) {
    console.error("[orders] 취소 실패", order.order_no, result.message);
    return;
  }
  await writeAuditLog(admin, {
    action: "order.cancel",
    targetType: "order",
    targetId: order.order_no,
    changes: { from: order.status, to: result.status },
  });
  revalidatePath("/[locale]/admin/orders", "layout");
}
