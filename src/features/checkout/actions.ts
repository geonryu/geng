"use server";

import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 주문 생성 — 결제창을 열기 직전에 호출한다.
 *
 * 클라이언트는 장바구니 항목 id 와 받는 사람 정보만 보낸다. 상품·옵션·수량은 서버가
 * 장바구니(RLS)에서 다시 읽고, 금액·재고 차감은 create_order() 가 한 트랜잭션에서 처리한다.
 */
const recipientSchema = z.object({
  name: z.string().trim().min(1, "받는 분 이름을 입력해주세요.").max(40),
  phone: z
    .string()
    .trim()
    .transform((value) => value.replace(/[^0-9]/g, ""))
    .pipe(z.string().regex(/^0\d{8,10}$/, "연락처를 확인해주세요.")),
  postcode: z.string().trim().regex(/^\d{5}$/, "우편번호 5자리를 입력해주세요."),
  address: z.string().trim().min(1, "주소를 입력해주세요.").max(200),
  addressDetail: z.string().trim().max(100).optional(),
  memo: z.string().trim().max(100).optional(),
});

const startSchema = z.object({
  cartItemIds: z.array(z.uuid()).min(1).max(50),
  recipient: recipientSchema,
  agreed: z.literal(true, { error: "주문 내용 확인 및 결제 진행에 동의해주세요." }),
});

export type StartCheckoutResult =
  | { ok: true; orderNo: string; amount: number; orderName: string }
  | { ok: false; message: string; field?: string };

/** create_order() 가 raise 하는 코드 → 화면 문구 */
const ORDER_ERRORS: Record<string, string> = {
  not_member: "회원 정보를 확인할 수 없습니다. 다시 로그인해주세요.",
  invalid_items: "주문할 상품이 없습니다.",
  invalid_quantity: "수량을 확인해주세요.",
  invalid_recipient: "배송지 정보를 확인해주세요.",
  product_unavailable: "판매가 끝났거나 구매할 수 없는 상품이 있습니다.",
  option_unavailable: "선택한 옵션을 구매할 수 없습니다.",
  option_required: "옵션을 선택해야 하는 상품이 있습니다.",
  sku_missing: "재고 정보가 등록되지 않은 상품이 있습니다. 고객센터로 문의해주세요.",
  out_of_stock: "재고가 부족한 상품이 있습니다. 수량을 줄이거나 다른 옵션을 선택해주세요.",
};

export async function startCheckout(input: z.input<typeof startSchema>): Promise<StartCheckoutResult> {
  if (!hasSupabaseEnv()) return { ok: false, message: "데이터베이스가 연결되지 않았습니다." };
  const member = await getCurrentMember();
  if (!member) return { ok: false, message: "로그인이 필요합니다." };

  const parsed = startSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue?.message ?? "입력값을 확인해주세요.", field: issue?.path.join(".") };
  }
  const { cartItemIds, recipient } = parsed.data;

  const supabase = await createClient();
  const { data: items, error: itemsError } = await supabase
    .from("cart_items")
    .select("product_id, option_id, quantity")
    .in("id", cartItemIds);
  if (itemsError) return { ok: false, message: "장바구니를 불러오지 못했습니다." };
  if (!items || items.length !== cartItemIds.length) {
    return { ok: false, message: "장바구니가 바뀌었습니다. 장바구니에서 다시 주문해주세요." };
  }

  const { data, error } = await supabase.rpc("create_order", {
    p_items: items.map((item) => ({
      product_id: item.product_id,
      option_id: item.option_id,
      quantity: item.quantity,
    })),
    p_recipient: {
      name: recipient.name,
      phone: recipient.phone,
      postcode: recipient.postcode,
      address: recipient.address,
      address_detail: recipient.addressDetail ?? "",
      memo: recipient.memo ?? "",
    },
  });

  if (error) {
    return { ok: false, message: ORDER_ERRORS[error.message] ?? "주문을 만들지 못했습니다. 잠시 후 다시 시도해주세요." };
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | { order_no: string; total_amount: number; order_name: string }
    | undefined;
  if (!row) return { ok: false, message: "주문을 만들지 못했습니다." };

  return { ok: true, orderNo: row.order_no, amount: row.total_amount, orderName: row.order_name };
}
