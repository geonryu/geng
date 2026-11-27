"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 검색 키워드 어드민 쓰기 (REQ003-01, area "products").
 * 권한 확인 → service role → 감사 로그 → revalidate. 내 DB 안의 매핑만 바꾸고 외부몰에는 쓰지 않는다.
 */
export type KeywordFormState = { error?: string; message?: string; ok?: number; id?: string };

const uuid = z.uuid("대상을 찾을 수 없습니다.");

const keywordSchema = z.object({
  id: uuid.optional(),
  keyword: z.string().trim().min(1, "키워드를 입력하세요.").max(50, "키워드는 50자 이하로 입력하세요."),
  synonyms: z.array(z.string().trim().min(1).max(50)).max(30, "동의어는 30개까지 등록할 수 있습니다."),
  isActive: z.boolean(),
});

function revalidateSearch() {
  revalidatePath("/[locale]/admin", "layout");
  revalidatePath("/[locale]/search", "page");
}

/** 쉼표 · 줄바꿈으로 나눈 동의어. 대소문자만 다른 중복과 키워드 자신은 뺀다. */
function splitSynonyms(raw: string, keyword: string) {
  const seen = new Set([keyword.trim().toLowerCase()]);
  const out: string[] = [];
  for (const value of raw.split(/[,\n]/).map((item) => item.trim())) {
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

export async function saveKeyword(_prev: KeywordFormState, formData: FormData): Promise<KeywordFormState> {
  const admin = await adminForAction("products");
  if ("error" in admin) return admin;

  const keyword = String(formData.get("keyword") ?? "");
  const parsed = keywordSchema.safeParse({
    id: formData.get("id") || undefined,
    keyword,
    synonyms: splitSynonyms(String(formData.get("synonyms") ?? ""), keyword),
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const v = parsed.data;
  const db = createAdminClient();

  const row = { keyword: v.keyword, synonyms: v.synonyms, is_active: v.isActive };
  const { data, error } = v.id
    ? await db.from("search_keywords").update(row).eq("id", v.id).select("id").maybeSingle()
    : await db.from("search_keywords").insert(row).select("id").single();
  if (error) {
    return { error: error.code === "23505" ? "이미 등록된 키워드입니다." : `저장하지 못했습니다: ${error.message}` };
  }
  if (!data) return { error: "키워드를 찾을 수 없습니다." };
  const id = (data as { id: string }).id;

  await writeAuditLog(admin, {
    action: v.id ? "search_keyword.update" : "search_keyword.create",
    targetType: "search_keyword",
    targetId: id,
    changes: row,
  });
  revalidateSearch();
  return { message: v.id ? "키워드를 수정했습니다." : "키워드를 등록했습니다. 이제 상품을 매핑하세요.", ok: Date.now(), id };
}

export async function toggleKeyword(formData: FormData) {
  const admin = await adminForAction("products");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  const isActive = formData.get("value") === "true";

  const { error } = await createAdminClient().from("search_keywords").update({ is_active: isActive }).eq("id", id.data);
  if (!error) await writeAuditLog(admin, { action: "search_keyword.toggle", targetType: "search_keyword", targetId: id.data, changes: { isActive } });
  revalidateSearch();
}

export async function deleteKeyword(formData: FormData) {
  const admin = await adminForAction("products");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;

  const { error } = await createAdminClient().from("search_keywords").delete().eq("id", id.data);
  if (!error) await writeAuditLog(admin, { action: "search_keyword.delete", targetType: "search_keyword", targetId: id.data });
  revalidateSearch();
}

/** 상품 매핑 추가 — 맨 뒤 순서로 붙인다. 이미 있으면 그대로 둔다. */
export async function addKeywordProduct(formData: FormData) {
  const admin = await adminForAction("products");
  if ("error" in admin) return;
  const keywordId = uuid.safeParse(formData.get("keywordId"));
  const productId = uuid.safeParse(formData.get("productId"));
  if (!keywordId.success || !productId.success) return;

  const db = createAdminClient();
  const { data: last } = await db
    .from("search_keyword_products")
    .select("sort_order")
    .eq("keyword_id", keywordId.data)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = ((last as { sort_order: number } | null)?.sort_order ?? -1) + 1;

  const { error } = await db
    .from("search_keyword_products")
    .upsert(
      { keyword_id: keywordId.data, product_id: productId.data, sort_order: sortOrder },
      { onConflict: "keyword_id,product_id", ignoreDuplicates: true },
    );
  if (!error) {
    await writeAuditLog(admin, {
      action: "search_keyword.map",
      targetType: "search_keyword",
      targetId: keywordId.data,
      changes: { productId: productId.data },
    });
  }
  revalidateSearch();
}

export async function removeKeywordProduct(formData: FormData) {
  const admin = await adminForAction("products");
  if ("error" in admin) return;
  const keywordId = uuid.safeParse(formData.get("keywordId"));
  const productId = uuid.safeParse(formData.get("productId"));
  if (!keywordId.success || !productId.success) return;

  const { error } = await createAdminClient()
    .from("search_keyword_products")
    .delete()
    .eq("keyword_id", keywordId.data)
    .eq("product_id", productId.data);
  if (!error) {
    await writeAuditLog(admin, {
      action: "search_keyword.unmap",
      targetType: "search_keyword",
      targetId: keywordId.data,
      changes: { productId: productId.data },
    });
  }
  revalidateSearch();
}

/** 매핑 순서 한 칸 위/아래 — 이웃과 sort_order 를 맞바꾼다. */
export async function moveKeywordProduct(formData: FormData) {
  const admin = await adminForAction("products");
  if ("error" in admin) return;
  const keywordId = uuid.safeParse(formData.get("keywordId"));
  const productId = uuid.safeParse(formData.get("productId"));
  const direction = formData.get("direction") === "up" ? "up" : "down";
  if (!keywordId.success || !productId.success) return;

  const db = createAdminClient();
  const { data } = await db
    .from("search_keyword_products")
    .select("product_id, sort_order")
    .eq("keyword_id", keywordId.data)
    .order("sort_order")
    .order("product_id");
  const rows = (data ?? []) as { product_id: string; sort_order: number }[];
  const index = rows.findIndex((row) => row.product_id === productId.data);
  const swap = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swap < 0 || swap >= rows.length) return;

  // 순서를 0..n 으로 다시 매기며 두 칸을 맞바꾼다 (같은 sort_order 가 겹쳐 있어도 확실히 움직이게).
  const ordered = rows.map((row) => row.product_id);
  [ordered[index], ordered[swap]] = [ordered[swap], ordered[index]];
  await Promise.all(
    ordered.map((id, order) =>
      db.from("search_keyword_products").update({ sort_order: order }).eq("keyword_id", keywordId.data).eq("product_id", id),
    ),
  );
  await writeAuditLog(admin, { action: "search_keyword.reorder", targetType: "search_keyword", targetId: keywordId.data });
  revalidateSearch();
}
