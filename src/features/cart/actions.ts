"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { NO_OPTION_ID } from "@/features/products/detail-queries";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 장바구니 서버 액션 — 회원 세션 + RLS(carts_own · cart_items_own) 로만 쓴다.
 * 장바구니에는 금액을 저장하지 않는다. 가격은 보여줄 때·주문할 때 DB 에서 다시 읽는다.
 */
export type CartActionResult =
  | { ok: true; itemIds: string[] }
  | { ok: false; reason: "login" | "invalid" | "unavailable" | "error"; message: string };

const MAX_QUANTITY = 99;

const addSchema = z.object({
  productId: z.uuid(),
  lines: z
    .array(
      z.object({
        optionId: z.string().min(1),
        quantity: z.int().min(1).max(MAX_QUANTITY),
      }),
    )
    .min(1)
    .max(20),
});

function optionIdOf(value: string): string | null {
  return value === NO_OPTION_ID ? null : value;
}

async function memberCartId(memberId: string) {
  const supabase = await createClient();
  const { data: existing } = await supabase.from("carts").select("id").eq("member_id", memberId).maybeSingle();
  if (existing) return { supabase, cartId: existing.id as string };

  const { data: created, error } = await supabase
    .from("carts")
    .insert({ member_id: memberId })
    .select("id")
    .single();
  if (error || !created) throw new Error(error?.message ?? "장바구니를 만들지 못했습니다.");
  return { supabase, cartId: created.id as string };
}

/** 상품상세의 선택 옵션들을 담는다. 같은 상품·옵션이 있으면 수량을 더한다. */
export async function addToCart(input: z.input<typeof addSchema>): Promise<CartActionResult> {
  if (!hasSupabaseEnv()) return { ok: false, reason: "error", message: "데이터베이스가 연결되지 않았습니다." };
  const member = await getCurrentMember();
  if (!member) return { ok: false, reason: "login", message: "로그인이 필요합니다." };

  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: "옵션과 수량을 확인해주세요." };
  const { productId, lines } = parsed.data;

  const { supabase, cartId } = await memberCartId(member.id);

  const { data: product } = await supabase
    .from("products")
    .select("id, status, product_options(id)")
    .eq("id", productId)
    .maybeSingle();
  if (!product || product.status !== "on_sale") {
    return { ok: false, reason: "unavailable", message: "지금은 구매할 수 없는 상품입니다." };
  }
  const optionIds = new Set(((product.product_options ?? []) as { id: string }[]).map((option) => option.id));
  for (const line of lines) {
    const optionId = optionIdOf(line.optionId);
    if (optionIds.size > 0 ? !optionId || !optionIds.has(optionId) : optionId !== null) {
      return { ok: false, reason: "invalid", message: "옵션을 다시 선택해주세요." };
    }
  }

  const itemIds: string[] = [];
  for (const line of lines) {
    const optionId = optionIdOf(line.optionId);
    let query = supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("cart_id", cartId)
      .eq("product_id", productId);
    query = optionId ? query.eq("option_id", optionId) : query.is("option_id", null);
    const { data: existing } = await query.maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("cart_items")
        .update({ quantity: Math.min(MAX_QUANTITY, existing.quantity + line.quantity) })
        .eq("id", existing.id);
      if (error) return { ok: false, reason: "error", message: "장바구니에 담지 못했습니다." };
      itemIds.push(existing.id as string);
    } else {
      const { data: inserted, error } = await supabase
        .from("cart_items")
        .insert({ cart_id: cartId, product_id: productId, option_id: optionId, quantity: line.quantity })
        .select("id")
        .single();
      if (error || !inserted) return { ok: false, reason: "error", message: "장바구니에 담지 못했습니다." };
      itemIds.push(inserted.id as string);
    }
  }

  revalidatePath("/[locale]/cart", "page");
  return { ok: true, itemIds };
}

export async function setCartQuantity(itemId: string, quantity: number): Promise<CartActionResult> {
  const member = await getCurrentMember();
  if (!member) return { ok: false, reason: "login", message: "로그인이 필요합니다." };
  const parsed = z.object({ itemId: z.uuid(), quantity: z.int().min(1).max(MAX_QUANTITY) }).safeParse({ itemId, quantity });
  if (!parsed.success) return { ok: false, reason: "invalid", message: "수량을 확인해주세요." };

  const supabase = await createClient();
  const { error } = await supabase.from("cart_items").update({ quantity }).eq("id", itemId);
  if (error) return { ok: false, reason: "error", message: "수량을 바꾸지 못했습니다." };
  revalidatePath("/[locale]/cart", "page");
  return { ok: true, itemIds: [itemId] };
}

export async function removeCartItems(itemIds: string[]): Promise<CartActionResult> {
  const member = await getCurrentMember();
  if (!member) return { ok: false, reason: "login", message: "로그인이 필요합니다." };
  const parsed = z.array(z.uuid()).min(1).max(100).safeParse(itemIds);
  if (!parsed.success) return { ok: false, reason: "invalid", message: "삭제할 상품을 선택해주세요." };

  const supabase = await createClient();
  const { error } = await supabase.from("cart_items").delete().in("id", parsed.data);
  if (error) return { ok: false, reason: "error", message: "삭제하지 못했습니다." };
  revalidatePath("/[locale]/cart", "page");
  return { ok: true, itemIds: parsed.data };
}
