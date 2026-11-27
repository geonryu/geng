"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { fromKstInput } from "@/features/content/period";
import { DEFAULT_LOCALE, isLocale, localeHref } from "@/i18n/config";
import { UploadError, uploadImage } from "@/lib/storage/upload";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 콘텐츠 어드민 쓰기 (REQ002-01 배너/테마 · REQ003-05 진열 탭).
 * 쓰기 정책이 없는 테이블이라 권한 확인(adminForAction("content")) 뒤 service role 로 쓴다.
 * 메인 화면이 바로 바뀌도록 로케일 레이아웃 전체를 다시 그린다.
 */

export type ContentFormState = { error?: string; message?: string };
export type UploadResult = { url?: string; error?: string };

function localeOf(formData: FormData) {
  const value = String(formData.get("locale") ?? "");
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

function revalidateContent() {
  revalidatePath("/[locale]", "layout");
}

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

const link = z
  .string()
  .trim()
  .min(1, "링크를 입력하세요")
  .refine((v) => (v.startsWith("/") && !v.startsWith("//")) || /^https?:\/\//.test(v), {
    message: "링크는 / 로 시작하는 사이트 내 경로나 http(s) 주소여야 합니다",
  });
const image = z
  .string()
  .trim()
  .min(1, "이미지를 올리거나 경로를 입력하세요")
  // 스토어의 next/image 는 Supabase Storage 공개 경로만 허용한다 (next.config.ts remotePatterns).
  .refine((v) => (v.startsWith("/") && !v.startsWith("//")) || isStorageUrl(v), {
    message: "이미지는 업로드하거나 / 로 시작하는 사이트 내 경로여야 합니다",
  });

function isStorageUrl(value: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  return Boolean(base) && value.startsWith(`${base}/storage/v1/object/public/`);
}
const sortOrder = z.coerce.number().int("순서는 정수여야 합니다").min(0).max(100000);

/** 노출 기간 — datetime-local(KST) 두 칸. */
function parsePeriod(formData: FormData): { startsAt: string | null; endsAt: string | null } | { error: string } {
  const startsAt = fromKstInput(text(formData, "startsAt"));
  const endsAt = fromKstInput(text(formData, "endsAt"));
  if (startsAt === undefined || endsAt === undefined) return { error: "노출 기간 형식을 확인하세요" };
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
    return { error: "노출 종료는 시작보다 늦어야 합니다" };
  }
  return { startsAt, endsAt };
}

async function nextSortOrder(table: "banners" | "release_items", slot?: string) {
  let query = createAdminClient().from(table).select("sort_order").order("sort_order", { ascending: false }).limit(1);
  if (slot) query = query.eq("slot", slot);
  const { data } = await query;
  const max = (data?.[0] as { sort_order: number } | undefined)?.sort_order;
  return max === undefined ? 0 : max + 10;
}

/**
 * 순서 바꾸기 공통 — 현재 순서대로 놓고 이웃과 맞바꾼 뒤 0,10,20… 으로 다시 매긴다.
 * 바뀐 행만 쓴다. 목록이 수십 건 이하라 건별 update 로 충분하다.
 */
async function swapOrder<K extends string>(
  rows: { key: K; sort_order: number }[],
  target: K,
  direction: "up" | "down",
  write: (key: K, sort: number) => PromiseLike<unknown>,
) {
  const list = [...rows];
  const index = list.findIndex((row) => row.key === target);
  const other = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || other < 0 || other >= list.length) return false;
  [list[index], list[other]] = [list[other], list[index]];
  await Promise.all(
    list.map((row, i) => (row.sort_order === i * 10 ? null : write(row.key, i * 10))).filter(Boolean),
  );
  return true;
}

const direction = (formData: FormData) => (formData.get("direction") === "up" ? "up" : "down");

// ── 이미지 업로드 ─────────────────────────────────────────────────────

/** 브라우저에서 리사이즈한 이미지를 content-images 버킷에 올리고 공개 URL 을 돌려준다. */
export async function uploadContentImage(formData: FormData): Promise<UploadResult> {
  const admin = await adminForAction("content");
  if ("error" in admin) return admin;

  const file = formData.get("file");
  const folder = formData.get("folder") === "releases" ? "releases" : "banners";
  if (!(file instanceof File)) return { error: "이미지 파일을 고르세요." };

  try {
    const url = await uploadImage("content-images", file, folder);
    return { url };
  } catch (error) {
    if (error instanceof UploadError) return { error: error.message };
    console.error("[content] 이미지 업로드 실패", error);
    return { error: "이미지를 올리지 못했습니다. 잠시 후 다시 시도하세요." };
  }
}

// ── 배너 ──────────────────────────────────────────────────────────────

const bannerSchema = z.object({
  id: z.string().uuid().optional(),
  slot: z.enum(["main", "sub"]),
  titleLines: z
    .array(z.string().max(80, "제목 한 줄은 80자 이하로 입력하세요"))
    .min(1, "제목을 한 줄 이상 입력하세요")
    .max(4, "제목은 4줄까지입니다"),
  subtitle: z.string().max(120, "부제는 120자 이하로 입력하세요"),
  href: link,
  imageSrc: image,
  imageAlt: z.string().max(200),
  sortOrder: z.union([z.literal(""), sortOrder]),
  isActive: z.boolean(),
});

export async function saveBanner(_prev: ContentFormState, formData: FormData): Promise<ContentFormState> {
  const admin = await adminForAction("content");
  if ("error" in admin) return admin;

  const period = parsePeriod(formData);
  if ("error" in period) return period;

  const parsed = bannerSchema.safeParse({
    id: text(formData, "id") || undefined,
    slot: formData.get("slot"),
    titleLines: text(formData, "titleLines")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
    subtitle: text(formData, "subtitle"),
    href: text(formData, "href"),
    imageSrc: text(formData, "imageSrc"),
    imageAlt: text(formData, "imageAlt"),
    sortOrder: text(formData, "sortOrder"),
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요" };

  const v = parsed.data;
  const row = {
    slot: v.slot,
    title_lines: v.titleLines,
    subtitle: v.subtitle || null,
    href: v.href,
    image_src: v.imageSrc,
    image_alt: v.imageAlt,
    is_active: v.isActive,
    starts_at: period.startsAt,
    ends_at: period.endsAt,
  };
  const supabase = createAdminClient();

  if (v.id) {
    const { error } = await supabase
      .from("banners")
      .update({ ...row, ...(v.sortOrder === "" ? {} : { sort_order: v.sortOrder }) })
      .eq("id", v.id);
    if (error) return { error: `저장하지 못했습니다: ${error.message}` };
    await writeAuditLog(admin, { action: "banner.update", targetType: "banner", targetId: v.id, changes: row });
    revalidateContent();
    return { message: "저장했습니다." };
  }

  const sort = v.sortOrder === "" ? await nextSortOrder("banners", v.slot) : v.sortOrder;
  const { data, error } = await supabase
    .from("banners")
    .insert({ ...row, sort_order: sort })
    .select("id")
    .single();
  if (error || !data) return { error: `저장하지 못했습니다: ${error?.message ?? "알 수 없는 오류"}` };

  await writeAuditLog(admin, { action: "banner.create", targetType: "banner", targetId: data.id, changes: row });
  revalidateContent();
  redirect(localeHref(localeOf(formData), `/admin/content/banners/${data.id}?created=1`));
}

export async function deleteBanner(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const { error } = await createAdminClient().from("banners").delete().eq("id", id);
  if (!error) await writeAuditLog(admin, { action: "banner.delete", targetType: "banner", targetId: id });
  revalidateContent();
  redirect(localeHref(localeOf(formData), "/admin/content/banners"));
}

export async function toggleBannerActive(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const isActive = formData.get("isActive") === "true";
  const { error } = await createAdminClient().from("banners").update({ is_active: isActive }).eq("id", id);
  if (!error) {
    await writeAuditLog(admin, { action: "banner.toggle", targetType: "banner", targetId: id, changes: { is_active: isActive } });
  }
  revalidateContent();
}

export async function moveBanner(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const supabase = createAdminClient();
  const { data: target } = await supabase.from("banners").select("slot").eq("id", id).maybeSingle();
  if (!target) return;
  const { data } = await supabase
    .from("banners")
    .select("id, sort_order")
    .eq("slot", target.slot)
    .order("sort_order")
    .order("created_at");

  const moved = await swapOrder(
    (data ?? []).map((row) => ({ key: row.id as string, sort_order: row.sort_order as number })),
    id,
    direction(formData),
    (key, sort) => supabase.from("banners").update({ sort_order: sort }).eq("id", key),
  );
  if (moved) await writeAuditLog(admin, { action: "banner.reorder", targetType: "banner", targetId: id });
  revalidateContent();
}

// 서브 배너 ↔ 상품

export async function addBannerProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const bannerId = text(formData, "bannerId");
  const productId = text(formData, "productId");
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("banner_products")
    .select("sort_order")
    .eq("banner_id", bannerId)
    .order("sort_order", { ascending: false })
    .limit(1);
  const sort = data?.[0] ? (data[0].sort_order as number) + 10 : 0;

  const { error } = await supabase
    .from("banner_products")
    .upsert({ banner_id: bannerId, product_id: productId, sort_order: sort }, { onConflict: "banner_id,product_id", ignoreDuplicates: true });
  if (!error) {
    await writeAuditLog(admin, { action: "banner.product_add", targetType: "banner", targetId: bannerId, changes: { productId } });
  }
  revalidateContent();
}

export async function removeBannerProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const bannerId = text(formData, "bannerId");
  const productId = text(formData, "productId");
  const { error } = await createAdminClient()
    .from("banner_products")
    .delete()
    .eq("banner_id", bannerId)
    .eq("product_id", productId);
  if (!error) {
    await writeAuditLog(admin, { action: "banner.product_remove", targetType: "banner", targetId: bannerId, changes: { productId } });
  }
  revalidateContent();
}

export async function moveBannerProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const bannerId = text(formData, "bannerId");
  const productId = text(formData, "productId");
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("banner_products")
    .select("product_id, sort_order")
    .eq("banner_id", bannerId)
    .order("sort_order");

  await swapOrder(
    (data ?? []).map((row) => ({ key: row.product_id as string, sort_order: row.sort_order as number })),
    productId,
    direction(formData),
    (key, sort) =>
      supabase.from("banner_products").update({ sort_order: sort }).eq("banner_id", bannerId).eq("product_id", key),
  );
  revalidateContent();
}

// ── 릴리즈 스트립 ─────────────────────────────────────────────────────

const releaseSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().min(1, "라벨을 입력하세요").max(60, "라벨은 60자 이하로 입력하세요"),
  title: z.string().min(1, "문구를 입력하세요").max(80, "문구는 80자 이하로 입력하세요"),
  href: link,
  imageSrc: image,
  imageAlt: z.string().max(200),
  sortOrder: z.union([z.literal(""), sortOrder]),
  isActive: z.boolean(),
});

export async function saveRelease(_prev: ContentFormState, formData: FormData): Promise<ContentFormState> {
  const admin = await adminForAction("content");
  if ("error" in admin) return admin;

  const period = parsePeriod(formData);
  if ("error" in period) return period;

  const parsed = releaseSchema.safeParse({
    id: text(formData, "id") || undefined,
    label: text(formData, "label"),
    title: text(formData, "title"),
    href: text(formData, "href"),
    imageSrc: text(formData, "imageSrc"),
    imageAlt: text(formData, "imageAlt"),
    sortOrder: text(formData, "sortOrder"),
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요" };

  const v = parsed.data;
  const row = {
    label: v.label,
    title: v.title,
    href: v.href,
    image_src: v.imageSrc,
    image_alt: v.imageAlt,
    is_active: v.isActive,
    starts_at: period.startsAt,
    ends_at: period.endsAt,
  };
  const supabase = createAdminClient();

  if (v.id) {
    const { error } = await supabase
      .from("release_items")
      .update({ ...row, ...(v.sortOrder === "" ? {} : { sort_order: v.sortOrder }) })
      .eq("id", v.id);
    if (error) return { error: `저장하지 못했습니다: ${error.message}` };
    await writeAuditLog(admin, { action: "release.update", targetType: "release_item", targetId: v.id, changes: row });
    revalidateContent();
    return { message: "저장했습니다." };
  }

  const sort = v.sortOrder === "" ? await nextSortOrder("release_items") : v.sortOrder;
  const { data, error } = await supabase
    .from("release_items")
    .insert({ ...row, sort_order: sort })
    .select("id")
    .single();
  if (error || !data) return { error: `저장하지 못했습니다: ${error?.message ?? "알 수 없는 오류"}` };

  await writeAuditLog(admin, { action: "release.create", targetType: "release_item", targetId: data.id, changes: row });
  revalidateContent();
  redirect(localeHref(localeOf(formData), "/admin/content/releases?created=1"));
}

export async function deleteRelease(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const { error } = await createAdminClient().from("release_items").delete().eq("id", id);
  if (!error) await writeAuditLog(admin, { action: "release.delete", targetType: "release_item", targetId: id });
  revalidateContent();
  redirect(localeHref(localeOf(formData), "/admin/content/releases"));
}

export async function toggleReleaseActive(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const isActive = formData.get("isActive") === "true";
  const { error } = await createAdminClient().from("release_items").update({ is_active: isActive }).eq("id", id);
  if (!error) {
    await writeAuditLog(admin, {
      action: "release.toggle",
      targetType: "release_item",
      targetId: id,
      changes: { is_active: isActive },
    });
  }
  revalidateContent();
}

export async function moveRelease(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const supabase = createAdminClient();
  const { data } = await supabase.from("release_items").select("id, sort_order").order("sort_order").order("created_at");

  const moved = await swapOrder(
    (data ?? []).map((row) => ({ key: row.id as string, sort_order: row.sort_order as number })),
    id,
    direction(formData),
    (key, sort) => supabase.from("release_items").update({ sort_order: sort }).eq("id", key),
  );
  if (moved) await writeAuditLog(admin, { action: "release.reorder", targetType: "release_item", targetId: id });
  revalidateContent();
}

// ── 진열 탭 ───────────────────────────────────────────────────────────

const tabSchema = z.object({
  id: z.string().uuid().optional(),
  section: z.enum(["popular", "product"]),
  label: z.string().trim().min(1, "탭 이름을 입력하세요").max(30, "탭 이름은 30자 이하로 입력하세요"),
});

export async function saveShowcaseTab(_prev: ContentFormState, formData: FormData): Promise<ContentFormState> {
  const admin = await adminForAction("content");
  if ("error" in admin) return admin;

  const parsed = tabSchema.safeParse({
    id: text(formData, "id") || undefined,
    section: formData.get("section"),
    label: text(formData, "label"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요" };

  const v = parsed.data;
  const supabase = createAdminClient();
  const duplicate = (code?: string) => (code === "23505" ? { error: "같은 영역에 같은 이름의 탭이 있습니다." } : null);

  if (v.id) {
    const { error } = await supabase.from("showcase_tabs").update({ label: v.label }).eq("id", v.id);
    if (error) return duplicate(error.code) ?? { error: `저장하지 못했습니다: ${error.message}` };
    await writeAuditLog(admin, { action: "showcase_tab.rename", targetType: "showcase_tab", targetId: v.id, changes: { label: v.label } });
    revalidateContent();
    return { message: "탭 이름을 바꿨습니다." };
  }

  const { data: last } = await supabase
    .from("showcase_tabs")
    .select("sort_order")
    .eq("section", v.section)
    .order("sort_order", { ascending: false })
    .limit(1);
  const sort = last?.[0] ? (last[0].sort_order as number) + 10 : 0;

  const { data, error } = await supabase
    .from("showcase_tabs")
    .insert({ section: v.section, label: v.label, sort_order: sort })
    .select("id")
    .single();
  if (error || !data) return duplicate(error?.code) ?? { error: `저장하지 못했습니다: ${error?.message ?? "알 수 없는 오류"}` };

  await writeAuditLog(admin, {
    action: "showcase_tab.create",
    targetType: "showcase_tab",
    targetId: data.id,
    changes: { section: v.section, label: v.label },
  });
  revalidateContent();
  redirect(localeHref(localeOf(formData), `/admin/content/showcase?section=${v.section}&tab=${data.id}`));
}

export async function deleteShowcaseTab(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const section = formData.get("section") === "product" ? "product" : "popular";
  const { error } = await createAdminClient().from("showcase_tabs").delete().eq("id", id);
  if (!error) await writeAuditLog(admin, { action: "showcase_tab.delete", targetType: "showcase_tab", targetId: id });
  revalidateContent();
  redirect(localeHref(localeOf(formData), `/admin/content/showcase?section=${section}`));
}

export async function moveShowcaseTab(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const id = text(formData, "id");
  const supabase = createAdminClient();
  const { data: target } = await supabase.from("showcase_tabs").select("section").eq("id", id).maybeSingle();
  if (!target) return;
  const { data } = await supabase
    .from("showcase_tabs")
    .select("id, sort_order")
    .eq("section", target.section)
    .order("sort_order")
    .order("label");

  await swapOrder(
    (data ?? []).map((row) => ({ key: row.id as string, sort_order: row.sort_order as number })),
    id,
    direction(formData),
    (key, sort) => supabase.from("showcase_tabs").update({ sort_order: sort }).eq("id", key),
  );
  revalidateContent();
}

export async function addTabProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const tabId = text(formData, "tabId");
  const productId = text(formData, "productId");
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("showcase_tab_products")
    .select("sort_order")
    .eq("tab_id", tabId)
    .order("sort_order", { ascending: false })
    .limit(1);
  const sort = data?.[0] ? (data[0].sort_order as number) + 10 : 0;

  const { error } = await supabase
    .from("showcase_tab_products")
    .upsert({ tab_id: tabId, product_id: productId, sort_order: sort }, { onConflict: "tab_id,product_id", ignoreDuplicates: true });
  if (!error) {
    await writeAuditLog(admin, { action: "showcase_tab.product_add", targetType: "showcase_tab", targetId: tabId, changes: { productId } });
  }
  revalidateContent();
}

export async function removeTabProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const tabId = text(formData, "tabId");
  const productId = text(formData, "productId");
  const { error } = await createAdminClient()
    .from("showcase_tab_products")
    .delete()
    .eq("tab_id", tabId)
    .eq("product_id", productId);
  if (!error) {
    await writeAuditLog(admin, {
      action: "showcase_tab.product_remove",
      targetType: "showcase_tab",
      targetId: tabId,
      changes: { productId },
    });
  }
  revalidateContent();
}

export async function moveTabProduct(formData: FormData) {
  const admin = await adminForAction("content");
  if ("error" in admin) return;

  const tabId = text(formData, "tabId");
  const productId = text(formData, "productId");
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("showcase_tab_products")
    .select("product_id, sort_order")
    .eq("tab_id", tabId)
    .order("sort_order");

  await swapOrder(
    (data ?? []).map((row) => ({ key: row.product_id as string, sort_order: row.sort_order as number })),
    productId,
    direction(formData),
    (key, sort) =>
      supabase.from("showcase_tab_products").update({ sort_order: sort }).eq("tab_id", tabId).eq("product_id", key),
  );
  revalidateContent();
}
