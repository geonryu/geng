"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_STATUSES,
  SKU_PATTERN,
  SLUG_PATTERN,
} from "@/features/products/admin/templates";
import type { ProductFormState, ProductPayload } from "@/features/products/admin/types";
import { UploadError, uploadImage } from "@/lib/storage/upload";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 상품 등록·수정 (ADM-PRD-002 · REQ004-01). 드래프트(source='draft') 상품만 쓴다 —
 * 미러 상품은 외부 채널이 원본이라 되쓰지 않는다 (AGENTS.md §1 데이터 방향).
 *
 * supabase-js 에는 트랜잭션이 없어서, 쓰기 순서를 "다시 저장하면 이어서 맞춰지는" 순서로 둔다:
 *   검증(쓰기 없음) → products → 빠진 옵션 정리 → 옵션 upsert → SKU → 이미지·스펙·안내 교체.
 * 모든 단계가 멱등(upsert · replace-all)이라 중간에 실패해도 같은 폼으로 다시 저장하면 된다.
 * 신규 상품도 id 를 클라이언트가 미리 정해 보내므로, 재시도가 중복 상품을 만들지 않는다.
 *
 * 재고 수량은 여기서 바꾸지 않는다 — 새 SKU 의 초기 수량만 넣고, 이후 조정은 마스터 재고에서 한다.
 */

const text = (max: number) => z.string().trim().max(max);
const won = z.int("금액은 정수(원)로 입력하세요").min(0, "금액은 0원 이상이어야 합니다").max(100_000_000);
const qty = z.int("수량은 정수로 입력하세요").min(0, "수량은 0 이상이어야 합니다").max(1_000_000);
// 업로드한 공개 URL 또는 /public 의 정적 경로
const imageSrc = z.string().trim().max(1000).regex(/^(https?:\/\/|\/)[^\s]*$/, "이미지 주소가 올바르지 않습니다");
const sku = z.string().trim().regex(SKU_PATTERN, "SKU 는 영문 대문자·숫자·하이픈만 쓸 수 있습니다").max(64);

const payloadSchema = z
  .object({
    id: z.uuid(),
    name: text(200).min(1, "상품명을 입력하세요"),
    slug: z.string().trim().regex(SLUG_PATTERN, "slug 는 영문 소문자·숫자·하이픈만 쓸 수 있습니다").max(80),
    category: z.enum(PRODUCT_CATEGORIES).nullable(),
    price: won,
    originalPrice: won.nullable(),
    status: z.enum(PRODUCT_STATUSES),
    shippingNotice: text(200),
    detailHeading: z.array(text(200)).max(20),
    highlights: z.array(text(300)).max(30),
    detailImageSrc: imageSrc.nullable(),
    options: z
      .array(
        z.object({
          id: z.uuid().nullable(),
          label: text(60).min(1, "옵션명을 입력하세요"),
          price: won,
          sku,
          initialQuantity: qty,
        }),
      )
      .max(100),
    baseSku: z.object({ sku: z.string().trim().max(64), initialQuantity: qty }),
    images: z.array(z.object({ src: imageSrc, alt: text(200) })).max(30),
    specs: z.array(z.object({ label: text(60).min(1, "스펙 항목명을 입력하세요"), value: text(500).min(1, "스펙 값을 입력하거나 행을 지우세요") })).max(40),
    guides: z
      .array(z.object({ label: text(60).min(1, "안내 제목을 입력하세요"), content: text(5000).min(1, "안내 내용을 입력하거나 행을 지우세요") }))
      .max(20),
  })
  .refine((v) => v.originalPrice === null || v.originalPrice > v.price, {
    message: "정가는 판매가보다 커야 합니다 (할인이 없으면 비워 두세요)",
    path: ["originalPrice"],
  })
  .refine((v) => new Set(v.options.map((o) => o.label)).size === v.options.length, {
    message: "같은 이름의 옵션이 있습니다",
    path: ["options"],
  })
  .refine((v) => new Set(v.options.map((o) => o.sku)).size === v.options.length, {
    message: "옵션끼리 SKU 가 겹칩니다",
    path: ["options"],
  })
  .refine((v) => v.options.length > 0 || SKU_PATTERN.test(v.baseSku.sku), {
    message: "SKU 는 영문 대문자·숫자·하이픈만 쓸 수 있습니다",
    path: ["baseSku"],
  });

type ExistingSku = { sku: string; option_id: string | null; quantity: number };

const fail = (error: string): ProductFormState => ({ error });

export async function saveProduct(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  const admin = await adminForAction("products");
  if ("error" in admin) return admin;

  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return fail("폼 값을 읽지 못했습니다. 새로고침 후 다시 시도하세요.");
  }
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력값을 확인하세요");
  const v: ProductPayload = parsed.data;

  const db = createAdminClient();

  // ── 1) 검증 — 아직 아무것도 쓰지 않는다 ─────────────────────────────
  const { data: existing, error: loadError } = await db
    .from("products")
    .select("id, source, slug, name, status, price")
    .eq("id", v.id)
    .maybeSingle();
  if (loadError) return fail(`상품 조회 실패: ${loadError.message}`);
  if (existing?.source === "mirror") return fail("외부 채널 원본 상품은 여기서 수정하지 않습니다.");
  const isCreate = !existing;

  const { data: slugOwner, error: slugError } = await db.from("products").select("id").eq("slug", v.slug).neq("id", v.id).maybeSingle();
  if (slugError) return fail(`slug 확인 실패: ${slugError.message}`);
  if (slugOwner) return fail(`slug "${v.slug}" 는 다른 상품이 쓰고 있습니다.`);

  const [{ data: dbOptions, error: optError }, { data: dbSkus, error: skuError }] = await Promise.all([
    db.from("product_options").select("id, label").eq("product_id", v.id),
    db.from("inventory_items").select("sku, option_id, quantity").eq("product_id", v.id),
  ]);
  if (optError) return fail(`옵션 조회 실패: ${optError.message}`);
  if (skuError) return fail(`SKU 조회 실패: ${skuError.message}`);
  const currentOptions = (dbOptions ?? []) as { id: string; label: string }[];
  const currentSkus = (dbSkus ?? []) as ExistingSku[];
  const skuByOption = new Map(currentSkus.map((s) => [s.option_id, s]));

  // 새 옵션 중 이름이 같은 옵션이 이미 있으면 그 id 를 쓴다 — 지난 저장이 중간에 끊긴 뒤
  // 같은 폼으로 다시 저장해도 옵션이 겹치지 않게 (재시도 멱등)
  const explicitIds = new Set(v.options.flatMap((o) => (o.id ? [o.id] : [])));
  v.options = v.options.map((o) =>
    o.id ? o : { ...o, id: currentOptions.find((c) => c.label === o.label && !explicitIds.has(c.id))?.id ?? null },
  );
  const keptOptionIds = new Set(v.options.flatMap((o) => (o.id ? [o.id] : [])));
  for (const id of keptOptionIds) {
    if (!currentOptions.some((o) => o.id === id)) return fail("이 상품에 없는 옵션이 포함되어 있습니다. 새로고침 후 다시 시도하세요.");
  }
  const removedOptions = currentOptions.filter((o) => !keptOptionIds.has(o.id));

  // 정리할 SKU — 빠진 옵션의 SKU, 그리고 옵션이 생기면 옵션 없는 단일 SKU
  const retiring: ExistingSku[] = removedOptions.flatMap((o) => {
    const s = skuByOption.get(o.id);
    return s ? [s] : [];
  });
  const baseExisting = skuByOption.get(null);
  if (v.options.length && baseExisting) retiring.push(baseExisting);
  for (const s of retiring) {
    if (s.quantity > 0) {
      return fail(
        s.option_id
          ? `SKU ${s.sku} 에 재고 ${s.quantity}개가 남아 있어 옵션을 지울 수 없습니다. 마스터 재고에서 0으로 맞춘 뒤 지우세요.`
          : `옵션 없는 SKU ${s.sku} 에 재고 ${s.quantity}개가 남아 있습니다. 마스터 재고에서 0으로 맞춘 뒤 옵션을 추가하세요.`,
      );
    }
  }

  // 새로 만들 SKU — 다른 상품이 쓰는 SKU 와 겹치면 안 된다
  const newSkus: { sku: string; optionKey: string | null; initialQuantity: number; label: string | null }[] = [];
  if (v.options.length) {
    for (const o of v.options) {
      if (o.id && skuByOption.has(o.id)) continue;
      newSkus.push({ sku: o.sku, optionKey: o.id ?? o.label, initialQuantity: o.initialQuantity, label: o.label });
    }
  } else if (!baseExisting) {
    newSkus.push({ sku: v.baseSku.sku, optionKey: null, initialQuantity: v.baseSku.initialQuantity, label: null });
  }
  if (newSkus.length) {
    const { data: taken, error } = await db.from("inventory_items").select("sku, product_id").in("sku", newSkus.map((s) => s.sku));
    if (error) return fail(`SKU 확인 실패: ${error.message}`);
    const clash = (taken ?? []).find((t) => !retiring.some((r) => r.sku === t.sku));
    if (clash) return fail(`SKU ${clash.sku} 는 이미 있습니다. 다른 SKU 를 입력하세요.`);
  }

  // ── 2) products ───────────────────────────────────────────────────
  const productRow = {
    slug: v.slug,
    name: v.name,
    category: v.category,
    price: v.price,
    original_price: v.originalPrice,
    status: v.status,
    shipping_notice: v.shippingNotice || null,
    thumbnail_src: v.images[0]?.src ?? null,
    detail_heading: v.detailHeading.filter(Boolean),
    highlights: v.highlights.filter(Boolean),
    detail_image_src: v.detailImageSrc,
  };
  const productWrite = isCreate
    ? await db.from("products").insert({ id: v.id, source: "draft", ...productRow })
    : await db.from("products").update(productRow).eq("id", v.id);
  if (productWrite.error) {
    const message = productWrite.error.code === "23505" ? "slug 가 다른 상품과 겹칩니다." : productWrite.error.message;
    return fail(`상품 저장 실패: ${message}`);
  }
  const partial = (step: string, message: string) =>
    fail(`${step} 실패: ${message} — 상품 기본 정보는 저장되었습니다. 같은 내용으로 다시 저장하면 이어서 반영됩니다.`);

  // ── 3) 빠진 옵션 · 옵션 없는 단일 SKU 정리 (옵션보다 SKU 를 먼저) ────────
  for (const s of retiring) {
    const { count, error } = await db.from("order_items").select("id", { count: "exact", head: true }).eq("sku", s.sku);
    if (error) return partial("SKU 정리", error.message);
    // 주문에 쓰인 SKU 는 지울 수 없다(ON DELETE RESTRICT) — 상품 연결만 끊어 이력으로 남긴다
    const result = count
      ? await db.from("inventory_items").update({ product_id: null, option_id: null, updated_by: admin.userId }).eq("sku", s.sku)
      : await db.from("inventory_items").delete().eq("sku", s.sku);
    if (result.error) return partial(`SKU ${s.sku} 정리`, result.error.message);
  }
  if (removedOptions.length) {
    const { error } = await db.from("product_options").delete().in("id", removedOptions.map((o) => o.id));
    if (error) return partial("옵션 삭제", error.message);
  }

  // ── 4) 옵션 upsert — 새 옵션 id 는 여기서 정한다 ──────────────────────
  const optionRows = v.options.map((o, index) => ({
    id: o.id ?? crypto.randomUUID(),
    product_id: v.id,
    label: o.label,
    price: o.price,
    sort_order: index,
  }));
  if (optionRows.length) {
    const { error } = await db.from("product_options").upsert(optionRows, { onConflict: "id" });
    if (error) {
      const message = error.code === "23505" ? "옵션 이름이 겹칩니다 (이름을 서로 바꾸려면 두 번에 나눠 저장하세요)" : error.message;
      return partial("옵션 저장", message);
    }
  }

  // ── 5) SKU — 새 SKU 는 초기 수량으로 만들고, 기존 SKU 는 이름만 맞춘다 ────
  const optionIdFor = (key: string | null) => {
    if (key === null) return null;
    const index = v.options.findIndex((o) => (o.id ?? o.label) === key);
    return optionRows[index]?.id ?? null;
  };
  const skuName = (label: string | null) => (label ? `${v.name} / ${label}` : v.name);
  if (newSkus.length) {
    const { error } = await db.from("inventory_items").insert(
      newSkus.map((s) => ({
        sku: s.sku,
        product_id: v.id,
        option_id: optionIdFor(s.optionKey),
        name: skuName(s.label),
        quantity: s.initialQuantity,
        updated_by: admin.userId,
      })),
    );
    if (error) return partial("SKU 생성", error.code === "23505" ? "SKU 가 이미 있습니다" : error.message);
  }
  const renames = v.options.length
    ? v.options.flatMap((o) => {
        const s = o.id ? skuByOption.get(o.id) : undefined;
        return s ? [{ sku: s.sku, name: skuName(o.label) }] : [];
      })
    : baseExisting
      ? [{ sku: baseExisting.sku, name: skuName(null) }]
      : [];
  for (const r of renames) {
    const { error } = await db.from("inventory_items").update({ name: r.name }).eq("sku", r.sku);
    if (error) return partial(`SKU ${r.sku} 이름 변경`, error.message);
  }

  // ── 6) 이미지 · 스펙 · 안내 — 전부 교체 ────────────────────────────────
  const replace = async (table: string, rows: Record<string, unknown>[]) => {
    const removed = await db.from(table).delete().eq("product_id", v.id);
    if (removed.error) return removed.error.message;
    if (!rows.length) return null;
    const inserted = await db.from(table).insert(rows.map((row, index) => ({ ...row, product_id: v.id, sort_order: index })));
    return inserted.error?.message ?? null;
  };
  const replaceErrors = [
    ["이미지 저장", await replace("product_images", v.images.map((i) => ({ src: i.src, alt: i.alt || v.name })))],
    ["스펙 저장", await replace("product_specs", v.specs)],
    ["안내 저장", await replace("product_guides", v.guides)],
  ].filter(([, error]) => error);
  if (replaceErrors.length) return partial(replaceErrors[0][0]!, replaceErrors[0][1]!);

  await writeAuditLog(admin, {
    action: isCreate ? "product.create" : "product.update",
    targetType: "product",
    targetId: v.id,
    changes: {
      ...(existing ? { before: { slug: existing.slug, name: existing.name, status: existing.status, price: existing.price } } : {}),
      after: { slug: v.slug, name: v.name, status: v.status, price: v.price, originalPrice: v.originalPrice },
      options: v.options.map((o) => o.label),
      removedOptions: removedOptions.map((o) => o.label),
      newSkus: newSkus.map((s) => ({ sku: s.sku, quantity: s.initialQuantity })),
      retiredSkus: retiring.map((s) => s.sku),
      images: v.images.length,
      specs: v.specs.length,
      guides: v.guides.length,
    },
  });

  revalidatePath("/[locale]/admin/products", "layout");
  revalidatePath("/[locale]", "layout");
  return { savedId: v.id, created: isCreate };
}

/**
 * 이미지 한 장 업로드 — 서버 액션 본문 한도(10MB) 때문에 한 장씩 보낸다.
 * 리사이즈·크롭은 브라우저에서 이미 끝난 파일이다. 돌려준 URL 을 폼 상태에 두고 저장 때 함께 보낸다.
 */
export async function uploadProductImage(formData: FormData): Promise<{ url?: string; error?: string }> {
  const admin = await adminForAction("products");
  if ("error" in admin) return admin;

  const productId = z.uuid().safeParse(formData.get("productId"));
  if (!productId.success) return { error: "상품 id 가 올바르지 않습니다." };
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "이미지 파일을 고르세요." };

  const { data: product } = await createAdminClient().from("products").select("source").eq("id", productId.data).maybeSingle();
  if (product?.source === "mirror") return { error: "외부 채널 원본 상품은 여기서 수정하지 않습니다." };

  try {
    return { url: await uploadImage("product-images", file, `products/${productId.data}`) };
  } catch (error) {
    if (error instanceof UploadError) return { error: error.message };
    console.error("[products] 이미지 업로드 실패", error);
    return { error: "이미지 업로드 중 오류가 발생했습니다." };
  }
}
