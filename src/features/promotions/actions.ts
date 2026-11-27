"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { couponFormValues, couponSchema } from "@/features/promotions/coupon-schema";
import { pointBalance } from "@/features/promotions/queries";
import { DEFAULT_LOCALE, isLocale, localeHref } from "@/i18n/config";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 프로모션 · 쇼핑몰 설정 관리자 액션. 권한 확인 후 service role 로 쓴다.
 * 적립금은 원장(point_ledger)에 'admin' 행을 추가하는 것으로만 조정한다 — 수정·삭제는 DB 가 거부한다.
 */
export type PromoFormState = { error?: string; message?: string };

const uuid = z.uuid();

function revalidateCoupons() {
  revalidatePath("/[locale]/admin/coupons", "layout");
}

function dbMessage(error: { code?: string; message: string }) {
  if (error.code === "23505") return "이미 쓰고 있는 쿠폰 코드입니다.";
  if (error.code === "23514") return `입력값이 규칙에 맞지 않습니다: ${error.message}`;
  return `저장하지 못했습니다: ${error.message}`;
}

// ── 쿠폰 ─────────────────────────────────────────────────────────────────────

/** 쿠폰 등록 · 수정. id 가 있으면 수정. 이미 발급된 쿠폰은 발급 방식을 바꿀 수 없다. */
export async function saveCoupon(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const admin = await adminForAction("promotions");
  if ("error" in admin) return admin;

  const parsed = couponSchema.safeParse(couponFormValues(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };
  const input = parsed.data;

  const rawId = String(formData.get("id") ?? "");
  const db = createAdminClient();

  if (rawId) {
    if (!uuid.safeParse(rawId).success) return { error: "쿠폰을 찾을 수 없습니다." };
    const { data: before } = await db.from("coupons").select("*").eq("id", rawId).maybeSingle();
    if (!before) return { error: "쿠폰을 찾을 수 없습니다." };
    if (before.issue_type !== input.issue_type) {
      const { count } = await db.from("member_coupons").select("id", { count: "exact", head: true }).eq("coupon_id", rawId);
      if ((count ?? 0) > 0) return { error: "이미 발급된 쿠폰은 발급 방식을 바꿀 수 없습니다." };
    }
    const { error } = await db.from("coupons").update(input).eq("id", rawId);
    if (error) return { error: dbMessage(error) };
    await writeAuditLog(admin, {
      action: "coupon.update",
      targetType: "coupon",
      targetId: rawId,
      changes: { before, after: input },
    });
    revalidateCoupons();
    return { message: "저장했습니다." };
  }

  const { data: created, error } = await db.from("coupons").insert(input).select("id").single();
  if (error || !created) return { error: dbMessage(error ?? { message: "알 수 없는 오류" }) };
  await writeAuditLog(admin, { action: "coupon.create", targetType: "coupon", targetId: created.id, changes: input });
  revalidateCoupons();

  const locale = String(formData.get("locale") ?? "");
  redirect(localeHref(isLocale(locale) ? locale : DEFAULT_LOCALE, `/admin/coupons/${created.id}`));
}

/** 사용 중지 · 다시 사용 (발급된 쿠폰도 즉시 쓸 수 없게 된다) */
export async function toggleCouponActive(formData: FormData): Promise<void> {
  const admin = await adminForAction("promotions");
  if ("error" in admin) return;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return;
  const active = formData.get("active") === "true";

  const { error } = await createAdminClient().from("coupons").update({ is_active: active }).eq("id", id.data);
  if (error) {
    console.error("[coupons] 상태 변경 실패", id.data, error.message);
    return;
  }
  await writeAuditLog(admin, {
    action: active ? "coupon.activate" : "coupon.deactivate",
    targetType: "coupon",
    targetId: id.data,
  });
  revalidateCoupons();
}

const ISSUE_CHUNK = 500;

async function insertMemberCoupons(couponId: string, memberIds: string[]) {
  const db = createAdminClient();
  let inserted = 0;
  for (let index = 0; index < memberIds.length; index += ISSUE_CHUNK) {
    const rows = memberIds.slice(index, index + ISSUE_CHUNK).map((memberId) => ({ coupon_id: couponId, member_id: memberId }));
    const { data, error } = await db
      .from("member_coupons")
      .upsert(rows, { onConflict: "coupon_id,member_id", ignoreDuplicates: true })
      .select("id");
    if (error) return { inserted, error: error.message };
    inserted += data?.length ?? 0;
  }
  return { inserted, error: null };
}

async function issuableCoupon(id: string, issueType: "all" | "targeted") {
  const { data } = await createAdminClient()
    .from("coupons")
    .select("id, issue_type, is_active, valid_until")
    .eq("id", id)
    .maybeSingle();
  if (!data) return "쿠폰을 찾을 수 없습니다.";
  if (data.issue_type !== issueType) return "이 쿠폰의 발급 방식으로는 발급할 수 없습니다.";
  if (!data.is_active) return "사용 중지된 쿠폰은 발급할 수 없습니다.";
  if (data.valid_until && new Date(data.valid_until as string) <= new Date()) return "기간이 끝난 쿠폰은 발급할 수 없습니다.";
  return null;
}

/** 전체 회원 발급 — 이미 받은 회원은 건너뛴다 (unique(coupon_id, member_id)). */
export async function issueCouponToAll(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const admin = await adminForAction("promotions");
  if ("error" in admin) return admin;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "쿠폰을 찾을 수 없습니다." };
  const invalid = await issuableCoupon(id.data, "all");
  if (invalid) return { error: invalid };

  const db = createAdminClient();
  const PAGE = 1000;
  let inserted = 0;
  let scanned = 0;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("members").select("id").order("id").range(from, from + PAGE - 1);
    if (error) return { error: `회원 목록을 읽지 못했습니다: ${error.message} (${inserted}명 발급됨)` };
    const ids = (data ?? []).map((row) => row.id as string);
    scanned += ids.length;
    const result = await insertMemberCoupons(id.data, ids);
    inserted += result.inserted;
    if (result.error) return { error: `발급 중 오류: ${result.error} (${inserted}명 발급됨, 다시 실행하면 이어서 발급합니다)` };
    if (ids.length < PAGE) break;
  }

  await writeAuditLog(admin, {
    action: "coupon.issue_all",
    targetType: "coupon",
    targetId: id.data,
    changes: { inserted, scanned },
  });
  revalidateCoupons();
  return { message: `${inserted}명에게 발급했습니다. (이미 보유 ${scanned - inserted}명 제외)` };
}

const LOGIN_ID = /^[a-z0-9]{4,16}$/;

/** 지정 회원 발급 — 아이디를 줄바꿈 · 쉼표 · 공백으로 구분해 받는다. */
export async function issueCouponToMembers(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const admin = await adminForAction("promotions");
  if ("error" in admin) return admin;
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "쿠폰을 찾을 수 없습니다." };

  const loginIds = [
    ...new Set(
      String(formData.get("loginIds") ?? "")
        .split(/[\s,]+/)
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (loginIds.length === 0) return { error: "회원 아이디를 입력해주세요." };
  if (loginIds.length > 1000) return { error: "한 번에 1,000명까지 발급할 수 있습니다." };
  const malformed = loginIds.filter((value) => !LOGIN_ID.test(value));
  if (malformed.length > 0) return { error: `아이디 형식이 아닙니다: ${malformed.slice(0, 10).join(", ")}` };

  const invalid = await issuableCoupon(id.data, "targeted");
  if (invalid) return { error: invalid };

  const db = createAdminClient();
  const found: { id: string; login_id: string }[] = [];
  for (let index = 0; index < loginIds.length; index += 200) {
    const { data, error } = await db.from("members").select("id, login_id").in("login_id", loginIds.slice(index, index + 200));
    if (error) return { error: `회원을 찾지 못했습니다: ${error.message}` };
    found.push(...((data ?? []) as { id: string; login_id: string }[]));
  }
  const foundIds = new Set(found.map((row) => row.login_id));
  const missing = loginIds.filter((value) => !foundIds.has(value));

  const result = await insertMemberCoupons(
    id.data,
    found.map((row) => row.id),
  );

  await writeAuditLog(admin, {
    action: "coupon.issue_targeted",
    targetType: "coupon",
    targetId: id.data,
    changes: { requested: loginIds.length, inserted: result.inserted, missing },
  });
  revalidateCoupons();

  if (result.error) return { error: `발급 중 오류: ${result.error} (${result.inserted}명 발급됨)` };
  const skipped = found.length - result.inserted;
  return {
    message: [
      `${result.inserted}명에게 발급했습니다.`,
      skipped > 0 ? `이미 보유 ${skipped}명 제외.` : "",
      missing.length > 0 ? `없는 아이디 ${missing.length}개: ${missing.slice(0, 20).join(", ")}${missing.length > 20 ? " …" : ""}` : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

// ── 적립금 ───────────────────────────────────────────────────────────────────

const adjustSchema = z.object({
  memberId: z.uuid({ error: "회원을 선택해주세요." }),
  amount: z
    .string()
    .trim()
    .transform((value) => Number(value.replace(/,/g, "")))
    .pipe(
      z
        .number({ error: "금액을 숫자로 입력해주세요." })
        .int("금액은 정수로 입력해주세요.")
        .refine((value) => value !== 0, "0이 아닌 금액을 입력해주세요.")
        .refine((value) => Math.abs(value) <= 10_000_000, "한 번에 1,000만 원까지 조정할 수 있습니다."),
    ),
  reason: z.string().trim().min(1, "조정 사유를 입력해주세요.").max(200, "사유는 200자 이내로 입력해주세요."),
});

/**
 * 관리자 적립금 조정 — 원장에 kind 'admin' 한 줄을 추가한다. 차감은 잔액을 넘지 못한다.
 * (잔액 확인과 추가 사이에 회원 주문이 끼어들 수 있다 — 원장 RPC 가 생기기 전까지의 한계.)
 */
export async function adjustPoints(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const admin = await adminForAction("promotions");
  if ("error" in admin) return admin;

  const parsed = adjustSchema.safeParse({
    memberId: formData.get("memberId"),
    amount: String(formData.get("amount") ?? ""),
    reason: String(formData.get("reason") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };
  const { memberId, amount, reason } = parsed.data;

  const db = createAdminClient();
  const { data: member } = await db.from("members").select("id, login_id").eq("id", memberId).maybeSingle();
  if (!member) return { error: "회원을 찾을 수 없습니다." };

  let balance: number;
  try {
    balance = await pointBalance(memberId);
  } catch (error) {
    return { error: `잔액을 확인하지 못했습니다: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (balance + amount < 0) {
    return { error: `차감액이 잔액(${balance.toLocaleString("ko-KR")}원)보다 큽니다.` };
  }

  // 잠금 + 잔액 검사 + 원장 추가를 DB 함수 하나로 (동시 주문과의 경합 방지)
  const { error } = await db.rpc("admin_adjust_points", {
    p_member: memberId,
    p_amount: amount,
    p_reason: reason,
    p_actor: admin.userId,
  });
  if (error) {
    if (error.message === "points_insufficient") return { error: "차감액이 현재 잔액보다 큽니다." };
    return { error: `조정하지 못했습니다: ${error.message}` };
  }

  await writeAuditLog(admin, {
    action: "points.adjust",
    targetType: "member",
    targetId: member.login_id as string,
    changes: { amount, reason, balanceBefore: balance, balanceAfter: balance + amount },
  });
  revalidatePath("/[locale]/admin/points", "layout");
  return { message: `${amount > 0 ? "적립" : "차감"} 완료 — 잔액 ${(balance + amount).toLocaleString("ko-KR")}원` };
}

// ── 쇼핑몰 설정 ──────────────────────────────────────────────────────────────

const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((value) => Number(value.replace(/,/g, "")))
    .pipe(
      z
        .number({ error: `${label}을(를) 숫자로 입력해주세요.` })
        .int(`${label}은(는) 정수로 입력해주세요.`)
        .min(min, `${label}은(는) ${min.toLocaleString("ko-KR")} 이상이어야 합니다.`)
        .max(max, `${label}이(가) 너무 큽니다.`),
    );

const settingsSchema = z.object({
  point_earn_rate: z
    .string()
    .trim()
    .transform((value) => Number(value))
    .pipe(
      z
        .number({ error: "적립률을 숫자로 입력해주세요." })
        .min(0, "적립률은 0~50% 사이로 입력해주세요.")
        .max(50, "적립률은 0~50% 사이로 입력해주세요.")
        .refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6, "적립률은 소수점 둘째 자리까지 입력할 수 있습니다."),
    ),
  min_payment_amount: wholeNumber("최소 결제금액", 100, 1_000_000),
  return_fee: wholeNumber("반품배송비", 0, 100_000),
  exchange_fee: wholeNumber("교환배송비", 0, 200_000),
});

export async function saveShopSettings(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const admin = await adminForAction("settings");
  if ("error" in admin) return admin;

  const parsed = settingsSchema.safeParse({
    point_earn_rate: String(formData.get("point_earn_rate") ?? ""),
    min_payment_amount: String(formData.get("min_payment_amount") ?? ""),
    return_fee: String(formData.get("return_fee") ?? ""),
    exchange_fee: String(formData.get("exchange_fee") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." };

  const db = createAdminClient();
  const { data: before } = await db
    .from("shop_settings")
    .select("point_earn_rate, min_payment_amount, return_fee, exchange_fee")
    .eq("id", true)
    .maybeSingle();
  const { error } = await db.from("shop_settings").update(parsed.data).eq("id", true);
  if (error) return { error: dbMessage(error) };

  await writeAuditLog(admin, {
    action: "settings.shop",
    targetType: "shop_settings",
    changes: { before, after: parsed.data },
  });
  revalidatePath("/[locale]/admin/settings/shop", "page");
  return { message: "저장했습니다. 이후 주문·반품부터 적용됩니다." };
}
