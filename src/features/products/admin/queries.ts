import { createClient } from "@/lib/supabase/server";
import { isProductCategory, isProductStatus, type ProductCategory, type ProductStatus } from "@/features/products/admin/templates";
import type { AdminProductDetail } from "@/features/products/admin/types";

/**
 * 상품 관리 조회 (ADM-PRD-001 · 002). 로그인 세션 클라이언트로 읽는다 —
 * products · product_options 는 is_admin() 읽기 정책, 이미지·스펙·안내는 공개 읽기,
 * inventory_items 는 is_admin() 읽기 정책이 있다.
 */
export const PRODUCTS_PAGE_SIZE = 30;

export type AdminProductRow = {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory | null;
  price: number;
  originalPrice: number | null;
  status: ProductStatus;
  source: "draft" | "mirror";
  thumbnailSrc: string | null;
  optionCount: number;
  /** SKU 가 하나도 없으면 null */
  totalStock: number | null;
  updatedAt: string;
};

type ListRow = {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  price: number;
  original_price: number | null;
  status: string;
  source: "draft" | "mirror";
  thumbnail_src: string | null;
  updated_at: string;
  product_options: { count: number }[] | null;
  inventory_items: { quantity: number }[] | null;
};

export async function listAdminProducts({
  q,
  status,
  category,
  page,
}: {
  q?: string;
  status?: string;
  category?: string;
  page: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * PRODUCTS_PAGE_SIZE;

  let query = supabase
    .from("products")
    .select(
      "id, slug, name, category, price, original_price, status, source, thumbnail_src, updated_at, product_options(count), inventory_items(quantity)",
      { count: "exact" },
    )
    .order("updated_at", { ascending: false })
    .range(from, from + PRODUCTS_PAGE_SIZE - 1);

  const term = q?.replace(/[,()%*\\]/g, " ").trim();
  if (term) query = query.or(`name.ilike.%${term}%,slug.ilike.%${term}%`);
  if (status && isProductStatus(status)) query = query.eq("status", status);
  if (category && isProductCategory(category)) query = query.eq("category", category);

  const { data, count, error } = await query;
  if (error) return { rows: [] as AdminProductRow[], total: 0, error: error.message };

  const rows: AdminProductRow[] = ((data ?? []) as unknown as ListRow[]).map((row) => {
    const stocks = row.inventory_items ?? [];
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      category: row.category && isProductCategory(row.category) ? row.category : null,
      price: row.price,
      originalPrice: row.original_price,
      status: isProductStatus(row.status) ? row.status : "draft",
      source: row.source,
      thumbnailSrc: row.thumbnail_src,
      optionCount: row.product_options?.[0]?.count ?? 0,
      totalStock: stocks.length ? stocks.reduce((sum, item) => sum + item.quantity, 0) : null,
      updatedAt: row.updated_at,
    };
  });
  return { rows, total: count ?? 0 };
}

type Sorted = { sort_order: number };
const bySort = (a: Sorted, b: Sorted) => a.sort_order - b.sort_order;

type DetailRow = {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  price: number;
  original_price: number | null;
  status: string;
  source: "draft" | "mirror";
  external_channel: string | null;
  external_product_id: string | null;
  shipping_notice: string | null;
  thumbnail_src: string | null;
  detail_heading: string[] | null;
  highlights: string[] | null;
  detail_image_src: string | null;
  updated_at: string;
  product_options: ({ id: string; label: string; price: number } & Sorted)[] | null;
  product_images: ({ src: string; alt: string } & Sorted)[] | null;
  product_specs: ({ label: string; value: string } & Sorted)[] | null;
  product_guides: ({ label: string; content: string } & Sorted)[] | null;
};

export async function getAdminProduct(id: string): Promise<AdminProductDetail | null> {
  const supabase = await createClient();
  const [{ data, error }, { data: skus, error: skuError }] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, slug, name, category, price, original_price, status, source, external_channel, external_product_id, " +
          "shipping_notice, thumbnail_src, detail_heading, highlights, detail_image_src, updated_at, " +
          "product_options(id, label, price, sort_order), product_images(src, alt, sort_order), " +
          "product_specs(label, value, sort_order), product_guides(label, content, sort_order)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("inventory_items").select("sku, option_id, quantity").eq("product_id", id).order("sku"),
  ]);
  if (error) throw new Error(`상품 조회 실패: ${error.message}`);
  if (skuError) throw new Error(`SKU 조회 실패: ${skuError.message}`);
  if (!data) return null;

  const row = data as unknown as DetailRow;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category && isProductCategory(row.category) ? row.category : null,
    price: row.price,
    originalPrice: row.original_price,
    status: isProductStatus(row.status) ? row.status : "draft",
    source: row.source,
    externalChannel: row.external_channel,
    externalProductId: row.external_product_id,
    shippingNotice: row.shipping_notice,
    thumbnailSrc: row.thumbnail_src,
    detailHeading: row.detail_heading ?? [],
    highlights: row.highlights ?? [],
    detailImageSrc: row.detail_image_src,
    updatedAt: row.updated_at,
    options: [...(row.product_options ?? [])]
      .sort(bySort)
      .map((o) => ({ id: o.id, label: o.label, price: o.price, sortOrder: o.sort_order })),
    images: [...(row.product_images ?? [])].sort(bySort).map(({ src, alt }) => ({ src, alt })),
    specs: [...(row.product_specs ?? [])].sort(bySort).map(({ label, value }) => ({ label, value })),
    guides: [...(row.product_guides ?? [])].sort(bySort).map(({ label, content }) => ({ label, content })),
    skus: ((skus ?? []) as { sku: string; option_id: string | null; quantity: number }[]).map((s) => ({
      sku: s.sku,
      optionId: s.option_id,
      quantity: s.quantity,
    })),
  };
}

/** 스토어프론트에서 살 수 있는가 — 판매중이고 모든 옵션(또는 단일 상품)에 SKU 가 있어야 한다. */
export function purchasability(product: AdminProductDetail): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (product.status !== "on_sale") reasons.push("상태가 판매중이 아닙니다");
  if (product.options.length) {
    const linked = new Set(product.skus.map((s) => s.optionId));
    const missing = product.options.filter((o) => !linked.has(o.id)).map((o) => o.label);
    if (missing.length) reasons.push(`SKU 없는 옵션: ${missing.join(", ")}`);
  } else if (!product.skus.some((s) => s.optionId === null)) {
    reasons.push("SKU 가 없습니다");
  }
  return { ok: reasons.length === 0, reasons };
}
