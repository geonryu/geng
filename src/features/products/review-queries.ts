import { cache } from "react";

import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 작성 가능한 상품후기 — 배송완료(delivered) 자사몰 주문의 상품 중 아직 후기가 없는 것.
 * 주문 · 주문상품은 RLS(orders_select_own · order_items_select_own)로 본인 것만 읽힌다.
 * 실제 작성 자격은 create_review() 가 한 번 더 확인한다.
 */
export type ReviewableItem = {
  orderItemId: string;
  orderNo: string;
  orderedAt: string;
  productName: string;
  productSlug: string | null;
  optionLabel: string | null;
  thumbnailSrc: string | null;
};

type OrderRow = {
  order_no: string;
  created_at: string;
  order_items: {
    id: string;
    product_id: string | null;
    product_name: string;
    option_label: string | null;
    thumbnail_src: string | null;
    product: { slug: string } | null;
  }[];
};

export const listReviewableItems = cache(async (memberId: string): Promise<ReviewableItem[]> => {
  if (!hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "order_no, created_at, order_items(id, product_id, product_name, option_label, thumbnail_src, product:products(slug))",
    )
    .eq("member_id", memberId)
    .eq("status", "delivered")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data) return [];

  const items = (data as unknown as OrderRow[]).flatMap((order) =>
    (order.order_items ?? [])
      // 삭제된 상품에는 후기를 붙일 곳이 없다
      .filter((item) => item.product_id !== null)
      .map((item) => ({
        orderItemId: item.id,
        orderNo: order.order_no,
        orderedAt: order.created_at,
        productName: item.product_name,
        productSlug: item.product?.slug ?? null,
        optionLabel: item.option_label,
        thumbnailSrc: item.thumbnail_src,
      })),
  );
  if (items.length === 0) return [];

  const { data: written } = await supabase
    .from("product_reviews")
    .select("order_item_id")
    .in(
      "order_item_id",
      items.map((item) => item.orderItemId),
    );
  const done = new Set(((written ?? []) as { order_item_id: string | null }[]).map((row) => row.order_item_id));

  return items.filter((item) => !done.has(item.orderItemId));
});
