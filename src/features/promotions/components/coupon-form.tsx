"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { saveCoupon, type PromoFormState } from "@/features/promotions/actions";
import { ISSUE_TYPE_LABEL, isoToKstInput } from "@/features/promotions/coupon-schema";
import type { CouponRow } from "@/features/promotions/queries";
import { useLocale } from "@/i18n/locale-context";

/** 쿠폰 등록 · 수정 (ADM-PRM-001). 발급된 쿠폰은 발급 방식을 잠근다. */
export function CouponForm({ coupon, issueTypeLocked = false }: { coupon?: CouponRow; issueTypeLocked?: boolean }) {
  const locale = useLocale();
  const [state, action, pending] = useActionState<PromoFormState, FormData>(saveCoupon, {});
  const [discountType, setDiscountType] = useState<string>(coupon?.discount_type ?? "fixed");
  const [issueType, setIssueType] = useState<string>(coupon?.issue_type ?? "all");
  const [active, setActive] = useState(coupon?.is_active ?? true);

  return (
    <form action={action} className="flex flex-col gap-5 rounded-field border border-line p-5">
      <input type="hidden" name="locale" value={locale} />
      {coupon && <input type="hidden" name="id" value={coupon.id} />}

      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="쿠폰명" required>
          <BoxField name="name" defaultValue={coupon?.name} maxLength={80} required />
        </FormField>
        <FormField label="발급 방식" required>
          {issueTypeLocked && <input type="hidden" name="issueType" value={issueType} />}
          <SelectField
            name={issueTypeLocked ? undefined : "issueType"}
            value={issueType}
            onChange={(event) => setIssueType(event.target.value)}
            disabled={issueTypeLocked}
          >
            {Object.entries(ISSUE_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
        </FormField>

        <FormField label="할인 방식" required>
          <SelectField name="discountType" value={discountType} onChange={(event) => setDiscountType(event.target.value)}>
            <option value="fixed">정액 (원)</option>
            <option value="percent">정률 (%)</option>
          </SelectField>
        </FormField>
        <FormField label={discountType === "percent" ? "할인율 (1~100%)" : "할인 금액 (원)"} required>
          <BoxField
            name="discountValue"
            type="number"
            min={1}
            max={discountType === "percent" ? 100 : undefined}
            step={1}
            defaultValue={coupon?.discount_value}
            required
          />
        </FormField>

        <FormField label="최소 주문금액 (원, 상품금액 기준)" required>
          <BoxField name="minOrderAmount" type="number" min={0} step={1} defaultValue={coupon?.min_order_amount ?? 0} required />
        </FormField>
        {discountType === "percent" ? (
          <FormField label="최대 할인액 (원, 비우면 제한 없음)">
            <BoxField name="maxDiscount" type="number" min={1} step={1} defaultValue={coupon?.max_discount ?? ""} />
          </FormField>
        ) : (
          <input type="hidden" name="maxDiscount" value="" />
        )}

        <FormField label="사용 시작 (KST, 비우면 즉시)">
          <BoxField name="validFrom" type="datetime-local" defaultValue={isoToKstInput(coupon?.valid_from ?? null)} />
        </FormField>
        <FormField label="사용 종료 (KST, 비우면 무기한)">
          <BoxField name="validUntil" type="datetime-local" defaultValue={isoToKstInput(coupon?.valid_until ?? null)} />
        </FormField>

        {issueType === "code" && (
          <FormField label="쿠폰 코드 (영문·숫자 4~30자, 대문자로 저장)" required>
            <BoxField name="code" defaultValue={coupon?.code ?? ""} maxLength={30} required />
          </FormField>
        )}
      </div>

      <label className="flex items-center gap-2 text-[14px] text-ink">
        <Checkbox name="isActive" checked={active} onChange={(event) => setActive(event.target.checked)} />
        사용 중 (해제하면 보유 회원도 쓸 수 없습니다)
      </label>

      <div className="flex items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {pending ? "저장 중…" : coupon ? "저장" : "등록"}
        </Button>
        {(state.error || state.message) && (
          <p role="status" className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>
            {state.error ?? state.message}
          </p>
        )}
      </div>
    </form>
  );
}
