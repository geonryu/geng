import { cache } from "react";

import type { CartLine } from "@/features/cart/types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

type CartItemRow = {
  id: string;
  quantity: number;
  scope: "domestic" | "overseas";
  product_id: string;
  option_id: string | null;
  product: {
    slug: string;
    name: string;
    price: number;
    original_price: number | null;
    thumbnail_src: string | null;
    status: string;
  } | null;
  option: { label: string; price: number } | null;
};

/**
 * 회원 장바구니. 가격은 담을 때가 아니라 지금의 상품·옵션 가격이다.
 * 판매중이 아닌 상품은 목록에 남기되 주문할 수 없게 표시한다.
 */
export const getCart = cache(async (memberId: string): Promise<CartLine[]> => {
  if (!hasSupabaseEnv()) return [];
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("cart_items")
    .select(
      "id, quantity, scope, product_id, option_id, " +
        "product:products(slug, name, price, original_price, thumbnail_src, status), " +
        "option:product_options(label, price), cart:carts!inner(member_id)",
    )
    .eq("cart.member_id", memberId)
    .order("created_at", { ascending: true });
  if (error || !data) return [];

  return (data as unknown as CartItemRow[])
    .filter((row) => row.product !== null)
    .map((row) => {
      const product = row.product!;
      const unitPrice = row.option?.price ?? product.price;
      return {
        id: row.id,
        productId: row.product_id,
        optionId: row.option_id,
        slug: product.slug,
        imageSrc: product.thumbnail_src ?? "/assets/icons/empty-state.svg",
        name: product.name,
        option: row.option?.label ?? "",
        originalPrice:
          product.original_price && !row.option ? product.original_price : undefined,
        price: unitPrice,
        quantity: row.quantity,
        purchasable: product.status === "on_sale",
      };
    });
});
