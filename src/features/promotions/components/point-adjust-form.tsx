"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { adjustPoints, type PromoFormState } from "@/features/promotions/actions";

/** 적립금 관리자 조정 — 양수는 지급, 음수는 차감. 원장에 한 줄 추가되고 되돌릴 때도 반대 금액으로 추가한다. */
export function PointAdjustForm({ memberId }: { memberId: string }) {
  const [state, action, pending] = useActionState<PromoFormState, FormData>(adjustPoints, {});

  return (
    <form action={action} className="grid gap-4 rounded-field border border-line p-5 md:grid-cols-[180px_1fr_auto] md:items-end">
      <input type="hidden" name="memberId" value={memberId} />
      <FormField label="금액 (± 원)" required>
        <BoxField name="amount" type="number" step={1} placeholder="예: 1000 / -500" required />
      </FormField>
      <FormField label="사유 (회원 적립금 내역에 보입니다)" required>
        <BoxField name="reason" maxLength={200} placeholder="예: 배송 지연 보상" required />
      </FormField>
      <Button type="submit" size="md" disabled={pending}>
        {pending ? "처리 중…" : "조정"}
      </Button>
      {(state.error || state.message) && (
        <p role="status" className={`text-[13px] md:col-span-3 ${state.error ? "text-sale" : "text-ink"}`}>
          {state.error ?? state.message}
        </p>
      )}
    </form>
  );
}
