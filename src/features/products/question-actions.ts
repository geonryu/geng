"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { createClient } from "@/lib/supabase/server";

export type QuestionFormState = { error?: string; message?: string; ok?: number };

const questionSchema = z.object({
  productId: z.uuid(),
  title: z.string().trim().min(1, "제목을 입력하세요.").max(100, "제목은 100자 이하로 입력하세요."),
  body: z.string().trim().min(5, "문의 내용을 5자 이상 입력하세요.").max(2000, "문의 내용은 2000자 이하로 입력하세요."),
  secret: z.boolean(),
});

/**
 * 상품 Q&A 작성 — 세션 클라이언트로 insert (RLS product_questions_insert_own: member_id = auth.uid()).
 * 작성자 표기는 이름 첫 글자 + 마스킹 (create_review 와 같은 규칙).
 */
export async function createProductQuestion(_prev: QuestionFormState, formData: FormData): Promise<QuestionFormState> {
  const member = await getCurrentMember();
  if (!member) return { error: "로그인 후 문의를 남길 수 있습니다." };

  const parsed = questionSchema.safeParse({
    productId: formData.get("productId"),
    title: formData.get("title") ?? "",
    body: formData.get("body") ?? "",
    secret: formData.get("secret") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };

  const supabase = await createClient();
  const { error } = await supabase.from("product_questions").insert({
    product_id: parsed.data.productId,
    member_id: member.id,
    title: parsed.data.title,
    body: parsed.data.body,
    secret: parsed.data.secret,
    author: `${member.name.slice(0, 1)}****`,
  });
  if (error) return { error: "문의를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요." };

  revalidatePath("/[locale]/products/[slug]", "page");
  return { message: "문의가 등록되었습니다.", ok: Date.now() };
}
