"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { isBankCode } from "@/features/payments/banks";
import { createClient } from "@/lib/supabase/server";

/**
 * 회원 교환 · 반품 신청 — DB 함수 request_claim() 이 자격(배송 상태 · 7일 · 남은 수량)을 확인한다.
 * 환불 금액은 여기서 계산하지 않는다. 관리자 회수 확인 후 quote_claim_refund() 가 정한다.
 */
export type ClaimRequestResult = { ok: true; message: string } | { ok: false; message: string };

const schema = z.object({
  orderNo: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  claimType: z.enum(["return", "exchange"]),
  reasonType: z.enum(["change_of_mind", "defect", "wrong_item"]),
  reasonDetail: z.string().trim().max(500).optional(),
  items: z
    .array(z.object({ orderItemId: z.uuid(), quantity: z.int().min(1).max(99) }))
    .min(1, "교환·반품할 상품을 선택해주세요."),
  refundAccount: z
    .object({
      bank: z.string().refine(isBankCode, "은행을 선택해주세요."),
      accountNumber: z
        .string()
        .transform((value) => value.replace(/[^0-9]/g, ""))
        .pipe(z.string().min(8, "계좌번호를 확인해주세요.").max(20)),
      holderName: z.string().trim().min(1, "예금주를 입력해주세요.").max(40),
    })
    .optional(),
});

const ERRORS: Record<string, string> = {
  claim_order_not_found: "주문을 찾을 수 없습니다.",
  claim_not_shipped: "배송이 시작된 주문만 교환·반품을 신청할 수 있습니다.",
  claim_invalid: "신청 내용을 확인해주세요.",
  claim_period_over: "단순 변심 교환·반품은 배송완료 후 7일 이내에만 신청할 수 있습니다.",
  claim_in_progress: "이미 처리 중인 교환·반품 신청이 있습니다.",
  claim_items_required: "교환·반품할 상품을 선택해주세요.",
  claim_items_invalid: "선택한 상품을 확인해주세요.",
  claim_quantity_exceeded: "신청 수량이 주문 수량(이미 반품한 수량 제외)보다 많습니다.",
  claim_refund_account_required: "가상계좌로 결제한 주문은 환불받을 계좌가 필요합니다.",
};

export async function requestClaim(input: z.input<typeof schema>): Promise<ClaimRequestResult> {
  const member = await getCurrentMember();
  if (!member) return { ok: false, message: "로그인이 필요합니다." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };
  const { orderNo, claimType, reasonType, reasonDetail, items, refundAccount } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_claim", {
    p_order_no: orderNo,
    p_claim_type: claimType,
    p_reason_type: reasonType,
    p_reason_detail: reasonDetail ?? "",
    p_items: items.map((item) => ({ order_item_id: item.orderItemId, quantity: item.quantity })),
    p_refund_account: refundAccount
      ? { bank: refundAccount.bank, account_number: refundAccount.accountNumber, holder_name: refundAccount.holderName }
      : null,
  });
  if (error) return { ok: false, message: ERRORS[error.message] ?? "신청하지 못했습니다. 고객센터로 문의해주세요." };

  revalidatePath("/[locale]/mypage", "layout");
  return { ok: true, message: "교환·반품 신청이 접수되었습니다. 확인 후 회수 안내를 드립니다." };
}
