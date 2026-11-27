import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 콘텐츠 어드민 조회. release_items · showcase 는 어드민 읽기 정책이 없어
 * (공개 정책은 is_active 행만 보인다) service role 로 읽는다.
 * **반드시 requireAdmin("content") 를 통과한 페이지에서만** 부른다.
 */

export type BannerSlot = "main" | "sub";

export type AdminBannerRow = {
  id: string;
  slot: BannerSlot;
  title_lines: string[];
  subtitle: string | null;
  href: string;
  image_src: string;
  image_alt: string;
  sort_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  updated_at: string;
};

export type AdminReleaseRow = {
  id: string;
  label: string;
  title: string;
  href: string;
  image_src: string;
  image_alt: string;
  sort_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  updated_at: string;
};

export type AdminProductPick = {
  id: string;
  slug: string;
  name: string;
  price: number;
  status: string;
  thumbnailSrc: string | null;
  sortOrder: number;
};

export type AdminShowcaseTab = {
  id: string;
  section: "popular" | "product";
  label: string;
  sort_order: number;
  productCount: number;
};

const BANNER_COLUMNS =
  "id, slot, title_lines, subtitle, href, image_src, image_alt, sort_order, is_active, starts_at, ends_at, updated_at";
const RELEASE_COLUMNS =
  "id, label, title, href, image_src, image_alt, sort_order, is_active, starts_at, ends_at, updated_at";

type ProductEmbed = {
  id: string;
  slug: string;
  name: string;
  price: number;
  status: string;
  thumbnail_src: string | null;
} | null;

function toPicks(links: { sort_order: number; product: ProductEmbed }[]): AdminProductPick[] {
  return [...links]
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter((link) => link.product !== null)
    .map((link) => {
      const p = link.product!;
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        price: p.price,
        status: p.status,
        thumbnailSrc: p.thumbnail_src,
        sortOrder: link.sort_order,
      };
    });
}

export async function listAdminBanners(): Promise<{ rows: AdminBannerRow[]; error?: string }> {
  const { data, error } = await createAdminClient()
    .from("banners")
    .select(BANNER_COLUMNS)
    .order("sort_order")
    .order("created_at");
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as AdminBannerRow[] };
}

export async function getAdminBanner(id: string) {
  const { data } = await createAdminClient()
    .from("banners")
    .select(`${BANNER_COLUMNS}, banner_products(sort_order, product:products(id, slug, name, price, status, thumbnail_src))`)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const { banner_products, ...banner } = data as unknown as AdminBannerRow & {
    banner_products: { sort_order: number; product: ProductEmbed }[] | null;
  };
  return { banner: banner as AdminBannerRow, products: toPicks(banner_products ?? []) };
}

export async function listAdminReleases(): Promise<{ rows: AdminReleaseRow[]; error?: string }> {
  const { data, error } = await createAdminClient()
    .from("release_items")
    .select(RELEASE_COLUMNS)
    .order("sort_order")
    .order("created_at");
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as AdminReleaseRow[] };
}

export async function getAdminRelease(id: string): Promise<AdminReleaseRow | null> {
  const { data } = await createAdminClient().from("release_items").select(RELEASE_COLUMNS).eq("id", id).maybeSingle();
  return (data as AdminReleaseRow | null) ?? null;
}

export async function listAdminShowcaseTabs(): Promise<{ rows: AdminShowcaseTab[]; error?: string }> {
  const { data, error } = await createAdminClient()
    .from("showcase_tabs")
    .select("id, section, label, sort_order, showcase_tab_products(count)")
    .order("sort_order")
    .order("label");
  if (error) return { rows: [], error: error.message };
  return {
    rows: (
      (data ?? []) as unknown as {
        id: string;
        section: "popular" | "product";
        label: string;
        sort_order: number;
        showcase_tab_products: { count: number }[] | null;
      }[]
    ).map((row) => ({
      id: row.id,
      section: row.section,
      label: row.label,
      sort_order: row.sort_order,
      productCount: row.showcase_tab_products?.[0]?.count ?? 0,
    })),
  };
}

export async function listShowcaseTabProducts(tabId: string): Promise<AdminProductPick[]> {
  const { data } = await createAdminClient()
    .from("showcase_tab_products")
    .select("sort_order, product:products(id, slug, name, price, status, thumbnail_src)")
    .eq("tab_id", tabId);
  return toPicks((data ?? []) as unknown as { sort_order: number; product: ProductEmbed }[]);
}

/** 상품 고르기 — 이름 검색. 진열 상태와 상관없이 찾되, 스토어에는 진열(display · on_sale) 상품만 보인다. */
export async function searchProductsForPicker(q: string, limit = 20): Promise<AdminProductPick[]> {
  const term = q.trim().replace(/[%_,()]/g, " ").trim();
  if (!term) return [];
  const { data } = await createAdminClient()
    .from("products")
    .select("id, slug, name, price, status, thumbnail_src")
    .ilike("name", `%${term}%`)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as NonNullable<ProductEmbed>[]).map((p, index) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    price: p.price,
    status: p.status,
    thumbnailSrc: p.thumbnail_src,
    sortOrder: index,
  }));
}

export const PRODUCT_STATUS_LABEL: Record<string, string> = {
  draft: "작성 중",
  display: "진열",
  on_sale: "판매 중",
  sale_ended: "판매종료",
  hidden: "노출종료",
};
