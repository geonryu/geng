import { createClient } from "@/lib/supabase/server";

/**
 * 검색 키워드 어드민 조회 (ADM-SRCH-001). 세션 클라이언트 — search_keywords 는
 * is_admin() 이면 비활성 키워드도 읽힌다. requireAdmin("products") 뒤에서만 부른다.
 */
export type MappedProduct = { id: string; name: string; slug: string; status: string; sortOrder: number };

export type AdminKeyword = {
  id: string;
  keyword: string;
  synonyms: string[];
  isActive: boolean;
  updatedAt: string;
  products: MappedProduct[];
};

export async function listAdminKeywords(q?: string): Promise<AdminKeyword[]> {
  const supabase = await createClient();
  let query = supabase
    .from("search_keywords")
    .select("id, keyword, synonyms, is_active, updated_at, search_keyword_products(sort_order, product:products(id, name, slug, status))");
  if (q) query = query.ilike("keyword", `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
  const { data } = await query.order("keyword").limit(500);

  return ((data ?? []) as unknown as {
    id: string;
    keyword: string;
    synonyms: string[] | null;
    is_active: boolean;
    updated_at: string;
    search_keyword_products: { sort_order: number; product: { id: string; name: string; slug: string; status: string } | null }[];
  }[]).map((row) => ({
    id: row.id,
    keyword: row.keyword,
    synonyms: row.synonyms ?? [],
    isActive: row.is_active,
    updatedAt: row.updated_at,
    products: (row.search_keyword_products ?? [])
      .filter((link) => link.product !== null)
      .map((link) => ({ ...link.product!, sortOrder: link.sort_order }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
  }));
}

/** 매핑할 상품 찾기 — 상품명 부분 일치, 모든 상태 (미진열 상품도 미리 매핑해 둘 수 있다). */
export async function searchProductsForMapping(q: string): Promise<{ id: string; name: string; slug: string; status: string }[]> {
  const term = q.trim().slice(0, 50);
  if (!term) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("id, name, slug, status")
    .ilike("name", `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []) as { id: string; name: string; slug: string; status: string }[];
}
