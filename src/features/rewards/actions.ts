"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentMember } from "@/features/account/queries";
import { createClient } from "@/lib/supabase/server";

/** 코드 쿠폰 등록 — DB 함수 redeem_coupon_code() 가 검증 · 중복을 막는다. */
export type RedeemState = { ok?: boolean; message?: string };

const ERRORS: Record<string, string> = {
  not_member: "로그인이 필요합니다.",
  coupon_code_invalid: "존재하지 않거나 기간이 지난 쿠폰 코드입니다.",
  coupon_already_owned: "이미 등록한 쿠폰입니다.",
};

export async function redeemCouponCode(_prev: RedeemState, formData: FormData): Promise<RedeemState> {
  const member = await getCurrentMember();
  if (!member) return { message: ERRORS.not_member };
  const parsed = z.string().trim().min(2).max(40).safeParse(formData.get("code"));
  if (!parsed.success) return { message: "쿠폰 코드를 입력해주세요." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("redeem_coupon_code", { p_code: parsed.data });
  if (error) return { message: ERRORS[error.message] ?? "쿠폰을 등록하지 못했습니다." };

  revalidatePath("/[locale]/mypage", "layout");
  return { ok: true, message: "쿠폰이 등록되었습니다." };
}
