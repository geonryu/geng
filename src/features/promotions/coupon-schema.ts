import { z } from "zod";

import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

/**
 * 쿠폰 입력 검증 — 0014_rewards.sql 의 check 제약과 같은 규칙을 먼저 걸러 화면 문구로 돌려준다.
 *  - percent 는 1~100, fixed 는 1원 이상
 *  - 코드는 issue_type = 'code' 일 때만, 그리고 반드시
 *  - valid_until > valid_from
 * 기간 입력은 datetime-local(KST) 문자열이다.
 */
export const ISSUE_TYPE_LABEL: Record<string, string> = { all: "전체 발급", code: "코드 등록", targeted: "지정 발급" };
export const DISCOUNT_TYPE_LABEL: Record<string, string> = { fixed: "정액", percent: "정률" };

const KST_INPUT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** datetime-local(KST) → ISO. 빈 값은 null. */
export function kstInputToIso(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}:00+09:00`).toISOString();
}

const INPUT_FORMAT = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** ISO → datetime-local(KST) 기본값 */
export function isoToKstInput(value: string | null): string {
  if (!value) return "";
  return INPUT_FORMAT.format(new Date(value)).replace(" ", "T");
}

const optionalInt = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value.replace(/,/g, ""))))
  .pipe(z.number().int("정수로 입력해주세요.").positive("0보다 커야 합니다.").nullable());

const requiredInt = (label: string, min: number) =>
  z
    .string()
    .trim()
    .transform((value) => Number(value.replace(/,/g, "")))
    .pipe(z.number({ error: `${label}을(를) 숫자로 입력해주세요.` }).int(`${label}은(는) 정수로 입력해주세요.`).min(min, `${label}은(는) ${min} 이상이어야 합니다.`));

const period = z
  .string()
  .trim()
  .refine((value) => value === "" || KST_INPUT.test(value), "기간 형식이 올바르지 않습니다.");

export const couponSchema = z
  .object({
    name: z.string().trim().min(1, "쿠폰명을 입력해주세요.").max(80, "쿠폰명은 80자 이내로 입력해주세요."),
    discountType: z.enum(["fixed", "percent"], { error: "할인 방식을 선택해주세요." }),
    discountValue: requiredInt("할인값", 1),
    maxDiscount: optionalInt,
    minOrderAmount: requiredInt("최소 주문금액", 0),
    validFrom: period,
    validUntil: period,
    issueType: z.enum(["all", "code", "targeted"], { error: "발급 방식을 선택해주세요." }),
    code: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase()),
    isActive: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.discountType === "percent" && value.discountValue > 100) {
      ctx.addIssue({ code: "custom", path: ["discountValue"], message: "정률 할인은 1~100% 사이로 입력해주세요." });
    }
    if (value.issueType === "code" && !/^[A-Z0-9_-]{4,30}$/.test(value.code)) {
      ctx.addIssue({ code: "custom", path: ["code"], message: "쿠폰 코드는 영문·숫자 4~30자로 입력해주세요." });
    }
    if (value.issueType !== "code" && value.code) {
      ctx.addIssue({ code: "custom", path: ["code"], message: "쿠폰 코드는 코드 등록형에서만 입력합니다." });
    }
    if (value.validFrom && value.validUntil && value.validUntil <= value.validFrom) {
      ctx.addIssue({ code: "custom", path: ["validUntil"], message: "종료 일시는 시작 일시보다 뒤여야 합니다." });
    }
  })
  .transform((value) => ({
    name: value.name,
    discount_type: value.discountType,
    discount_value: value.discountValue,
    // 정액 쿠폰에는 최대 할인액이 의미가 없다
    max_discount: value.discountType === "percent" ? value.maxDiscount : null,
    min_order_amount: value.minOrderAmount,
    valid_from: kstInputToIso(value.validFrom),
    valid_until: kstInputToIso(value.validUntil),
    issue_type: value.issueType,
    code: value.issueType === "code" ? value.code : null,
    is_active: value.isActive,
  }));

export type CouponInput = z.output<typeof couponSchema>;

export function couponFormValues(formData: FormData) {
  const text = (key: string) => String(formData.get(key) ?? "");
  return {
    name: text("name"),
    discountType: text("discountType"),
    discountValue: text("discountValue"),
    maxDiscount: text("maxDiscount"),
    minOrderAmount: text("minOrderAmount"),
    validFrom: text("validFrom"),
    validUntil: text("validUntil"),
    issueType: text("issueType"),
    code: text("code"),
    isActive: formData.get("isActive") === "on",
  };
}

/** "정률 10% (최대 5,000원)" · "정액 3,000원" */
export function discountText(coupon: { discount_type: string; discount_value: number; max_discount: number | null }) {
  if (coupon.discount_type === "percent") {
    return `${coupon.discount_value}%${coupon.max_discount ? ` (최대 ${formatWon(coupon.max_discount)}원)` : ""}`;
  }
  return `${formatWon(coupon.discount_value)}원`;
}

export function couponPeriod(coupon: { valid_from: string | null; valid_until: string | null }) {
  if (!coupon.valid_from && !coupon.valid_until) return "제한 없음";
  return `${coupon.valid_from ? kstDateTime(coupon.valid_from) : "즉시"} ~ ${coupon.valid_until ? kstDateTime(coupon.valid_until) : "무기한"}`;
}

export function couponExpired(coupon: { valid_until: string | null }, now: Date = new Date()) {
  return Boolean(coupon.valid_until && new Date(coupon.valid_until) <= now);
}
