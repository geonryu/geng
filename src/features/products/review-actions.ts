"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { UploadError, uploadImage } from "@/lib/storage/upload";
import { createClient } from "@/lib/supabase/server";

export type ReviewFormState = { error?: string; message?: string; ok?: number };

const reviewSchema = z.object({
  orderItemId: z.uuid(),
  rating: z.coerce.number().int().min(1, "별점을 고르세요.").max(5, "별점을 고르세요."),
  title: z.string().trim().max(100, "제목은 100자 이하로 입력하세요."),
  body: z.string().trim().min(10, "후기 내용을 10자 이상 입력하세요.").max(2000, "후기 내용은 2000자 이하로 입력하세요."),
});

/** create_review() 가 올리는 예외 코드 → 화면 문구 */
const REVIEW_ERRORS: Record<string, string> = {
  review_not_allowed: "본인이 주문한 상품에만 후기를 작성할 수 있습니다.",
  review_not_delivered: "배송이 완료된 주문 상품에만 후기를 작성할 수 있습니다.",
  review_exists: "이미 후기를 작성한 상품입니다.",
  review_body_required: "후기 내용을 입력하세요.",
};

/**
 * 상품후기 작성 — 세션 클라이언트로 create_review() RPC 를 부른다.
 * 작성 자격(본인 · 배송완료 · 1회)은 RPC 가 확인한다. 사진은 자격을 먼저 확인한 뒤에만 올려
 * 거절될 후기의 사진이 Storage 에 남지 않게 한다.
 */
export async function createReview(_prev: ReviewFormState, formData: FormData): Promise<ReviewFormState> {
  const member = await getCurrentMember();
  if (!member) return { error: "로그인이 필요합니다." };

  const parsed = reviewSchema.safeParse({
    orderItemId: formData.get("orderItemId"),
    rating: formData.get("rating") ?? 0,
    title: formData.get("title") ?? "",
    body: formData.get("body") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const v = parsed.data;

  const supabase = await createClient();

  const photo = formData.get("photo");
  let imageSrc: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    // 사전 확인: 본인 · 배송완료 주문 상품이고 아직 후기가 없는지 (RLS 로 본인 주문만 읽힌다)
    const [{ data: item }, { data: existing }] = await Promise.all([
      supabase.from("order_items").select("id, order:orders!inner(status, member_id)").eq("id", v.orderItemId).maybeSingle(),
      supabase.from("product_reviews").select("id").eq("order_item_id", v.orderItemId).maybeSingle(),
    ]);
    const order = (item as unknown as { order: { status: string; member_id: string } | null } | null)?.order;
    if (!order || order.member_id !== member.id) return { error: REVIEW_ERRORS.review_not_allowed };
    if (order.status !== "delivered") return { error: REVIEW_ERRORS.review_not_delivered };
    if (existing) return { error: REVIEW_ERRORS.review_exists };

    try {
      imageSrc = await uploadImage("product-images", photo, "reviews");
    } catch (error) {
      return { error: error instanceof UploadError ? error.message : "사진을 올리지 못했습니다." };
    }
  }

  const { error } = await supabase.rpc("create_review", {
    p_order_item_id: v.orderItemId,
    p_rating: v.rating,
    p_title: v.title,
    p_body: v.body,
    p_image_src: imageSrc,
  });
  if (error) {
    const code = Object.keys(REVIEW_ERRORS).find((key) => error.message.includes(key));
    return { error: code ? REVIEW_ERRORS[code] : "후기를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  revalidatePath("/[locale]/mypage/reviews", "page");
  revalidatePath("/[locale]/products/[slug]", "page");
  return { message: "후기가 등록되었습니다. 소중한 후기 감사합니다.", ok: Date.now() };
}
