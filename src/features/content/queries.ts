import { cache } from "react";

import type { ProductListItem } from "@/components/ui/product-list-row";
import {
  MAIN_BANNER_SLIDES,
  POPULAR_TABS,
  PRODUCT_TABS,
  RELEASE_ITEMS,
  SUB_BANNER_ITEMS,
} from "@/app/[locale]/(storefront)/main-page-data";
import { isWithinPeriod } from "@/features/content/period";
import type { MainBannerSlide, ReleaseItem, SubBannerItem } from "@/features/content/types";
import type { ShowcaseProduct, ShowcaseTab } from "@/features/products/types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 메인 화면 콘텐츠 DAL (REQ002-01 · REQ003-05).
 *
 * 공개 RLS(is_active 행만, 진열 상품만)로 anon 세션에서 읽는다. 노출 기간은 행 수가
 * 적어 앱에서 거른다 — starts_at <= now < ends_at (비어 있으면 제한 없음).
 *
 * 섹션마다 따로 폴백한다: DB 가 0행이거나 에러(마이그레이션 전)거나 env 가 없으면
 * main-page-data.ts 의 목업을 그대로 쓴다. listProducts 와 같은 방식이다.
 */

const PLACEHOLDER_IMAGE = "/assets/icons/empty-state.svg";
const VISIBLE_STATUSES = new Set(["display", "on_sale"]);

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  price: number;
  original_price: number | null;
  thumbnail_src: string | null;
  status: string;
};

const PRODUCT_COLUMNS = "id, slug, name, price, original_price, thumbnail_src, status";

type Period = { starts_at: string | null; ends_at: string | null };

function visible<T extends Period>(rows: T[]): T[] {
  const now = Date.now();
  return rows.filter((row) => isWithinPeriod(row, now));
}

function bySort<T extends { sort_order: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.sort_order - b.sort_order);
}

/** 임베드된 상품 중 공개 진열(display · on_sale)만. sale_ended 는 RLS 상 읽히지만 메인에는 안 올린다. */
function visibleProducts(links: { sort_order: number; product: ProductRow | null }[]): ProductRow[] {
  return bySort(links)
    .map((link) => link.product)
    .filter((product): product is ProductRow => product !== null && VISIBLE_STATUSES.has(product.status));
}

function toShowcaseProduct(row: ProductRow): ShowcaseProduct {
  return {
    id: row.id,
    title: row.name,
    price: row.price,
    href: `/products/${row.slug}`,
    imageSrc: row.thumbnail_src ?? PLACEHOLDER_IMAGE,
    imageAlt: row.name,
    // 시안의 1line / 2line variant — 긴 상품명은 두 줄 카드로 둔다.
    titleLines: row.name.length > 30 ? 2 : 1,
    // 정가가 판매가보다 높을 때만 할인 표시 (calcSaleRate 가 같은 조건으로 null 을 낸다).
    sale: row.original_price && row.original_price > row.price ? { originalPrice: row.original_price } : undefined,
  };
}

function toListItem(row: ProductRow): ProductListItem {
  return {
    id: row.id,
    imageSrc: row.thumbnail_src ?? PLACEHOLDER_IMAGE,
    title: row.name,
    price: row.price,
    originalPrice: row.original_price && row.original_price > row.price ? row.original_price : undefined,
    href: `/products/${row.slug}`,
  };
}

/** main_banner 슬라이드 */
export const getMainBannerSlides = cache(async (): Promise<MainBannerSlide[]> => {
  if (!hasSupabaseEnv()) return MAIN_BANNER_SLIDES;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("banners")
    .select("id, title_lines, subtitle, href, image_src, image_alt, sort_order, starts_at, ends_at")
    .eq("slot", "main")
    .eq("is_active", true)
    .order("sort_order")
    .order("created_at");
  if (error || !data) return MAIN_BANNER_SLIDES;

  const rows = visible(
    data as (Period & {
      id: string;
      title_lines: string[];
      subtitle: string | null;
      href: string;
      image_src: string;
      image_alt: string;
    })[],
  );
  if (rows.length === 0) return MAIN_BANNER_SLIDES;

  return rows.map((row) => ({
    id: row.id,
    titleLines: row.title_lines,
    subtitle: row.subtitle ?? "",
    href: row.href,
    imageSrc: row.image_src,
    imageAlt: row.image_alt,
  }));
});

/** Release 스트립 */
export const getReleaseItems = cache(async (): Promise<ReleaseItem[]> => {
  if (!hasSupabaseEnv()) return RELEASE_ITEMS;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("release_items")
    .select("id, label, title, href, image_src, image_alt, starts_at, ends_at")
    .eq("is_active", true)
    .order("sort_order")
    .order("created_at");
  if (error || !data) return RELEASE_ITEMS;

  const rows = visible(
    data as {
      id: string;
      label: string;
      title: string;
      href: string;
      image_src: string;
      image_alt: string;
      starts_at: string | null;
      ends_at: string | null;
    }[],
  );
  if (rows.length === 0) return RELEASE_ITEMS;

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    title: row.title,
    href: row.href,
    imageSrc: row.image_src,
    imageAlt: row.image_alt,
  }));
});

/** 서브 배너 + 딸린 상품 */
export const getSubBannerItems = cache(async (): Promise<SubBannerItem[]> => {
  if (!hasSupabaseEnv()) return SUB_BANNER_ITEMS;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("banners")
    .select(
      `id, href, image_src, image_alt, starts_at, ends_at, banner_products(sort_order, product:products(${PRODUCT_COLUMNS}))`,
    )
    .eq("slot", "sub")
    .eq("is_active", true)
    .order("sort_order")
    .order("created_at");
  if (error || !data) return SUB_BANNER_ITEMS;

  const rows = visible(
    data as unknown as {
      id: string;
      href: string;
      image_src: string;
      image_alt: string;
      starts_at: string | null;
      ends_at: string | null;
      banner_products: { sort_order: number; product: ProductRow | null }[] | null;
    }[],
  );
  if (rows.length === 0) return SUB_BANNER_ITEMS;

  return rows.map((row) => ({
    id: row.id,
    href: row.href,
    imageSrc: row.image_src,
    imageAlt: row.image_alt,
    products: visibleProducts(row.banner_products ?? []).map(toListItem),
  }));
});

/** 진열 탭 — section: 'popular' = Most Popular, 'product' = Product */
export const getShowcaseTabs = cache(async (section: "popular" | "product"): Promise<ShowcaseTab[]> => {
  const fallback = section === "popular" ? POPULAR_TABS : PRODUCT_TABS;
  if (!hasSupabaseEnv()) return fallback;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("showcase_tabs")
    .select(`id, label, sort_order, showcase_tab_products(sort_order, product:products(${PRODUCT_COLUMNS}))`)
    .eq("section", section)
    .order("sort_order");
  if (error || !data) return fallback;

  const tabs = (
    data as unknown as {
      id: string;
      label: string;
      showcase_tab_products: { sort_order: number; product: ProductRow | null }[] | null;
    }[]
  )
    .map((tab) => ({
      id: tab.id,
      label: tab.label,
      products: visibleProducts(tab.showcase_tab_products ?? []).map(toShowcaseProduct),
    }))
    // 진열할 상품이 없는 탭은 눌러도 빈 화면이라 내린다.
    .filter((tab) => tab.products.length > 0);

  return tabs.length > 0 ? tabs : fallback;
});
