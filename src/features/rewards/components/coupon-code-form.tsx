"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { BoxField } from "@/components/ui/text-field";
import { redeemCouponCode, type RedeemState } from "@/features/rewards/actions";

/** 쿠폰 코드 등록 */
export function CouponCodeForm() {
  const [state, action, pending] = useActionState<RedeemState, FormData>(redeemCouponCode, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <BoxField name="code" placeholder="쿠폰 코드를 입력하세요" aria-label="쿠폰 코드" autoComplete="off" />
        <Button type="submit" size="md" tone="solid" className="shrink-0" disabled={pending}>
          등록
        </Button>
      </div>
      {state.message && (
        <p role="status" className={state.ok ? "text-[13px] text-ink" : "text-[13px] text-sale"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
