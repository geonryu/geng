import { cache } from "react";

import { PRODUCT_DETAILS } from "@/app/[locale]/(storefront)/products/[slug]/product-detail-data";
import type { ProductDetail } from "@/features/products/detail-types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** 옵션이 없는 상품의 단일 선택지 id — 장바구니·주문에서는 option_id = null 로 바뀐다. */
export const NO_OPTION_ID = "none";

export type ProductDetailResult = {
  detail: ProductDetail;
  /** DB 상품이면 id, 목업이면 null */
  productId: string | null;
  /** 판매중(on_sale)인 DB 상품만 장바구니·구매가 가능하다 */
  purchasable: boolean;
};

const SHIPPING_NOTICE_DEFAULT = "3,000원 (70,000원 이상 무료배송)";

/**
 * 상품상세 조회. 공개 진열 상태(display · on_sale · sale_ended)만 RLS 로 읽힌다.
 * DB 에 없으면 시안 목업으로 폴백하되, 목업은 구매할 수 없다.
 */
export const getProductBySlug = cache(async (slug: string): Promise<ProductDetailResult | null> => {
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, slug, name, price, status, shipping_notice, thumbnail_src, detail_heading, highlights, detail_image_src, " +
          "product_options(id, label, price, sort_order), product_images(id, src, alt, sort_order), " +
          "product_specs(label, value, sort_order), product_guides(id, label, content, sort_order)",
      )
      .eq("slug", slug)
      .maybeSingle();

    if (!error && data) return { ...toDetail(data as unknown as ProductRow), productId: (data as unknown as ProductRow).id };
  }

  const mock = PRODUCT_DETAILS[slug];
  return mock ? { detail: mock, productId: null, purchasable: false } : null;
});

type Sorted = { sort_order: number };
type ProductRow = {
  id: string;
  slug: string;
  name: string;
  price: number;
  status: string;
  shipping_notice: string | null;
  thumbnail_src: string | null;
  detail_heading: string[] | null;
  highlights: string[] | null;
  detail_image_src: string | null;
  product_options: ({ id: string; label: string; price: number } & Sorted)[];
  product_images: ({ id: string; src: string; alt: string } & Sorted)[];
  product_specs: ({ label: string; value: string } & Sorted)[];
  product_guides: ({ id: string; label: string; content: string } & Sorted)[];
};

const bySort = (a: Sorted, b: Sorted) => a.sort_order - b.sort_order;

function toDetail(row: ProductRow): Omit<ProductDetailResult, "productId"> {
  const options = [...(row.product_options ?? [])].sort(bySort).map(({ id, label, price }) => ({ id, label, price }));
  const images = [...(row.product_images ?? [])].sort(bySort);

  return {
    purchasable: row.status === "on_sale",
    detail: {
      slug: row.slug,
      name: row.name,
      price: row.price,
      shippingNotice: row.shipping_notice ?? SHIPPING_NOTICE_DEFAULT,
      breadcrumb: [{ label: "홈", href: "/" }, { label: "SHOP", href: "/shop" }, { label: row.name }],
      gallery:
        images.length > 0
          ? images.map(({ id, src, alt }) => ({ id, src, alt: alt || row.name }))
          : row.thumbnail_src
            ? [{ id: "thumb", src: row.thumbnail_src, alt: row.name }]
            : [],
      options: options.length > 0 ? options : [{ id: NO_OPTION_ID, label: row.name, price: row.price }],
      detailHeading: row.detail_heading ?? [row.name],
      specs: [...(row.product_specs ?? [])].sort(bySort).map(({ label, value }) => ({ label, value })),
      highlights: row.highlights ?? [],
      detailImageSrc: row.detail_image_src ?? "",
      reviews: [],
      questions: [],
      guides: [...(row.product_guides ?? [])].sort(bySort).map(({ id, label, content }) => ({ id, label, content })),
    },
  };
}
