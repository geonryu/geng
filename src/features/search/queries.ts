import { cache } from "react";

import type { ProductSummary } from "@/features/products/queries";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 상품 검색 (REQ003-01 기본형) — 세션 클라이언트 + RLS.
 *
 * 1) search_keywords 의 keyword 또는 synonyms 와 검색어가 (대소문자 무시) 같으면
 *    매핑된 상품을 sort_order 순으로 앞에 둔다.
 * 2) 상품명에 검색어가 들어간 진열 상품(display · on_sale)을 뒤에 붙인다. 중복은 뺀다.
 */
const COLUMNS = "id, slug, name, price, original_price, thumbnail_src, status";
const VISIBLE = new Set(["display", "on_sale"]);
const LIMIT = 60;

type Row = {
  id: string;
  slug: string;
  name: string;
  price: number;
  original_price: number | null;
  thumbnail_src: string | null;
  status: string;
};

function toSummary(row: Row): ProductSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    price: row.price,
    originalPrice: row.original_price,
    thumbnailSrc: row.thumbnail_src,
  };
}

/** ilike 패턴의 와일드카드(% _ \)를 글자 그대로 찾도록 이스케이프한다. */
function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function normalizeQuery(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 50) : "";
}

export const searchProducts = cache(async (query: string): Promise<ProductSummary[]> => {
  const q = normalizeQuery(query);
  if (!q || !hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const lower = q.toLowerCase();

  const [keywords, byName] = await Promise.all([
    // 활성 키워드만 공개 읽기된다. 키워드 수가 적어 전부 받아 앱에서 대소문자 무시 비교한다.
    supabase
      .from("search_keywords")
      .select("keyword, synonyms, search_keyword_products(sort_order, product:products(" + COLUMNS + "))")
      .eq("is_active", true)
      .limit(1000),
    supabase
      .from("products")
      .select(COLUMNS)
      .in("status", ["display", "on_sale"])
      .ilike("name", `%${escapeLike(q)}%`)
      .order("created_at", { ascending: false })
      .limit(LIMIT),
  ]);

  type KeywordRow = {
    keyword: string;
    synonyms: string[] | null;
    search_keyword_products: { sort_order: number; product: Row | null }[];
  };

  const mapped = ((keywords.data ?? []) as unknown as KeywordRow[])
    .filter(
      (row) =>
        row.keyword.trim().toLowerCase() === lower ||
        (row.synonyms ?? []).some((synonym) => synonym.trim().toLowerCase() === lower),
    )
    .flatMap((row) => [...(row.search_keyword_products ?? [])].sort((a, b) => a.sort_order - b.sort_order))
    .map((link) => link.product)
    .filter((row): row is Row => row !== null && VISIBLE.has(row.status));

  const seen = new Set<string>();
  const results: ProductSummary[] = [];
  for (const row of [...mapped, ...((byName.data ?? []) as Row[])]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    results.push(toSummary(row));
    if (results.length >= LIMIT) break;
  }
  return results;
});
