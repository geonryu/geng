"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { SUPPORT_CATEGORIES } from "@/features/support/types";
import { createClient } from "@/lib/supabase/server";

export type InquiryFormState = { error?: string; message?: string; ok?: number };

const inquirySchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES, { error: "문의 유형을 고르세요." }),
  orderNo: z
    .string()
    .regex(/^[A-Za-z0-9_-]{6,64}$/)
    .optional(),
  title: z.string().trim().min(1, "제목을 입력하세요.").max(100, "제목은 100자 이하로 입력하세요."),
  body: z.string().trim().min(5, "문의 내용을 5자 이상 입력하세요.").max(3000, "문의 내용은 3000자 이하로 입력하세요."),
});

/**
 * 1:1 문의 작성 — 세션 클라이언트로 insert 한다 (RLS inquiries_insert_own:
 * member_id = auth.uid(), status = pending). service role 을 쓰지 않는다.
 */
export async function createInquiry(_prev: InquiryFormState, formData: FormData): Promise<InquiryFormState> {
  const member = await getCurrentMember();
  if (!member) return { error: "로그인이 필요합니다." };

  const parsed = inquirySchema.safeParse({
    category: formData.get("category"),
    orderNo: formData.get("orderNo") ? String(formData.get("orderNo")) : undefined,
    title: formData.get("title") ?? "",
    body: formData.get("body") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };

  const supabase = await createClient();

  // 주문번호는 본인 주문일 때만 붙인다 (RLS 로 남의 주문은 안 읽힌다).
  if (parsed.data.orderNo) {
    const { data } = await supabase
      .from("orders")
      .select("id")
      .eq("order_no", parsed.data.orderNo)
      .eq("member_id", member.id)
      .maybeSingle();
    if (!data) return { error: "주문번호를 확인할 수 없습니다." };
  }

  const { error } = await supabase.from("inquiries").insert({
    member_id: member.id,
    order_no: parsed.data.orderNo ?? null,
    category: parsed.data.category,
    title: parsed.data.title,
    body: parsed.data.body,
  });
  if (error) return { error: "문의를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요." };

  revalidatePath("/[locale]/support/inquiry", "page");
  return { message: "문의가 등록되었습니다. 답변이 등록되면 이 화면에서 확인할 수 있습니다.", ok: Date.now() };
}
