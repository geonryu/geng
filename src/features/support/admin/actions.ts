"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { SUPPORT_CATEGORIES } from "@/features/support/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 고객센터 · 상품 Q&A 어드민 쓰기. 권한 확인(adminForAction) → service role → 감사 로그.
 * 1:1 문의 · 공지 · FAQ 는 "support", 상품 Q&A 답변은 "products" 영역이다.
 */
export type SupportFormState = { error?: string; message?: string; ok?: number };

const uuid = z.uuid("대상을 찾을 수 없습니다.");
const flag = (value: FormDataEntryValue | null) => value === "on" || value === "true";
const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

function revalidateSupport() {
  revalidatePath("/[locale]/admin", "layout");
  revalidatePath("/[locale]/support", "layout");
}

// ── 1:1 문의 답변 ──────────────────────────────────────────────────────────
const answerSchema = z.object({
  id: uuid,
  answer: z.string().trim().min(1, "답변 내용을 입력하세요.").max(5000, "답변은 5000자 이하로 입력하세요."),
});

/** 답변 등록 · 수정. 저장하면 상태가 답변완료로 바뀌고 회원의 1:1 문의 화면에 바로 보인다. */
export async function answerInquiry(_prev: SupportFormState, formData: FormData): Promise<SupportFormState> {
  const admin = await adminForAction("support");
  if ("error" in admin) return admin;

  const parsed = answerSchema.safeParse({ id: formData.get("id"), answer: text(formData.get("answer")) });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };

  const { data, error } = await createAdminClient()
    .from("inquiries")
    .update({
      status: "answered",
      answer_body: parsed.data.answer,
      answered_at: new Date().toISOString(),
      answered_by: admin.userId,
    })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  if (!data) return { error: "문의를 찾을 수 없습니다." };

  await writeAuditLog(admin, { action: "inquiry.answer", targetType: "inquiry", targetId: parsed.data.id });
  revalidateSupport();
  return { message: "답변을 저장했습니다.", ok: Date.now() };
}

// ── 공지사항 ──────────────────────────────────────────────────────────────
const noticeSchema = z.object({
  id: uuid.optional(),
  title: z.string().trim().min(1, "제목을 입력하세요.").max(200, "제목은 200자 이하로 입력하세요."),
  body: z.string().trim().min(1, "본문을 입력하세요.").max(20000),
  isPinned: z.boolean(),
  isPublished: z.boolean(),
});

/** 공지 등록 · 수정. 처음 게시할 때 published_at 을 찍고, 이후 수정에서는 유지한다. */
export async function saveNotice(_prev: SupportFormState, formData: FormData): Promise<SupportFormState> {
  const admin = await adminForAction("support");
  if ("error" in admin) return admin;

  const parsed = noticeSchema.safeParse({
    id: formData.get("id") || undefined,
    title: text(formData.get("title")),
    body: text(formData.get("body")),
    isPinned: flag(formData.get("isPinned")),
    isPublished: flag(formData.get("isPublished")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const v = parsed.data;
  const db = createAdminClient();

  let publishedAt: string | null = null;
  if (v.isPublished) {
    const { data: current } = v.id
      ? await db.from("notices").select("published_at").eq("id", v.id).maybeSingle()
      : { data: null };
    publishedAt = (current as { published_at: string | null } | null)?.published_at ?? new Date().toISOString();
  }

  const row = { title: v.title, body: v.body, is_pinned: v.isPinned, is_published: v.isPublished, published_at: publishedAt };
  const { data, error } = v.id
    ? await db.from("notices").update(row).eq("id", v.id).select("id").maybeSingle()
    : await db.from("notices").insert(row).select("id").single();
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  if (!data) return { error: "공지를 찾을 수 없습니다." };

  await writeAuditLog(admin, {
    action: v.id ? "notice.update" : "notice.create",
    targetType: "notice",
    targetId: (data as { id: string }).id,
    changes: { title: v.title, isPinned: v.isPinned, isPublished: v.isPublished },
  });
  revalidateSupport();
  return { message: v.id ? "공지를 수정했습니다." : "공지를 등록했습니다.", ok: Date.now() };
}

export async function deleteNotice(formData: FormData) {
  const admin = await adminForAction("support");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;

  const { error } = await createAdminClient().from("notices").delete().eq("id", id.data);
  if (!error) await writeAuditLog(admin, { action: "notice.delete", targetType: "notice", targetId: id.data });
  revalidateSupport();
}

/** 목록에서 바로 게시 · 내림 / 고정 · 해제 */
export async function toggleNotice(formData: FormData) {
  const admin = await adminForAction("support");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  const field = formData.get("field");
  if (!id.success || (field !== "is_published" && field !== "is_pinned")) return;
  const value = formData.get("value") === "true";

  const db = createAdminClient();
  const patch: Record<string, unknown> = { [field]: value };
  if (field === "is_published" && value) {
    const { data } = await db.from("notices").select("published_at").eq("id", id.data).maybeSingle();
    patch.published_at = (data as { published_at: string | null } | null)?.published_at ?? new Date().toISOString();
  }
  if (field === "is_published" && !value) patch.published_at = null;

  const { error } = await db.from("notices").update(patch).eq("id", id.data);
  if (!error) await writeAuditLog(admin, { action: "notice.toggle", targetType: "notice", targetId: id.data, changes: { [field]: value } });
  revalidateSupport();
}

// ── FAQ ───────────────────────────────────────────────────────────────────
const faqSchema = z.object({
  id: uuid.optional(),
  category: z.enum(SUPPORT_CATEGORIES, { error: "분류를 고르세요." }),
  question: z.string().trim().min(1, "질문을 입력하세요.").max(300, "질문은 300자 이하로 입력하세요."),
  answer: z.string().trim().min(1, "답변을 입력하세요.").max(10000),
  sortOrder: z.coerce.number().int("순서는 정수로 입력하세요.").min(0).max(9999),
  isPublished: z.boolean(),
});

export async function saveFaq(_prev: SupportFormState, formData: FormData): Promise<SupportFormState> {
  const admin = await adminForAction("support");
  if ("error" in admin) return admin;

  const parsed = faqSchema.safeParse({
    id: formData.get("id") || undefined,
    category: formData.get("category"),
    question: text(formData.get("question")),
    answer: text(formData.get("answer")),
    sortOrder: formData.get("sortOrder") || 0,
    isPublished: flag(formData.get("isPublished")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const v = parsed.data;
  const db = createAdminClient();

  const row = { category: v.category, question: v.question, answer: v.answer, sort_order: v.sortOrder, is_published: v.isPublished };
  const { data, error } = v.id
    ? await db.from("faqs").update(row).eq("id", v.id).select("id").maybeSingle()
    : await db.from("faqs").insert(row).select("id").single();
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  if (!data) return { error: "FAQ 를 찾을 수 없습니다." };

  await writeAuditLog(admin, {
    action: v.id ? "faq.update" : "faq.create",
    targetType: "faq",
    targetId: (data as { id: string }).id,
    changes: { category: v.category, question: v.question, isPublished: v.isPublished },
  });
  revalidateSupport();
  return { message: v.id ? "FAQ 를 수정했습니다." : "FAQ 를 등록했습니다.", ok: Date.now() };
}

export async function deleteFaq(formData: FormData) {
  const admin = await adminForAction("support");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;

  const { error } = await createAdminClient().from("faqs").delete().eq("id", id.data);
  if (!error) await writeAuditLog(admin, { action: "faq.delete", targetType: "faq", targetId: id.data });
  revalidateSupport();
}

// ── 상품 Q&A 답변 (products 영역) ──────────────────────────────────────────
/** 답변 등록 · 수정. 줄마다 text[] 한 칸 — 상품상세 Q&A 가 줄 단위로 그린다. */
export async function answerProductQuestion(_prev: SupportFormState, formData: FormData): Promise<SupportFormState> {
  const admin = await adminForAction("products");
  if ("error" in admin) return admin;

  const parsed = answerSchema.safeParse({ id: formData.get("id"), answer: text(formData.get("answer")) });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };

  const lines = parsed.data.answer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

  const { data, error } = await createAdminClient()
    .from("product_questions")
    .update({ status: "answered", answer_body: lines, answered_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: `저장하지 못했습니다: ${error.message}` };
  if (!data) return { error: "문의를 찾을 수 없습니다." };

  await writeAuditLog(admin, { action: "product_question.answer", targetType: "product_question", targetId: parsed.data.id });
  revalidatePath("/[locale]/admin", "layout");
  revalidatePath("/[locale]/products/[slug]", "page");
  return { message: "답변을 저장했습니다.", ok: Date.now() };
}
