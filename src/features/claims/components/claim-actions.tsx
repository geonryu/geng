"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { changeClaimStatus, executeClaimRefund, type ClaimFormState } from "@/features/claims/actions";

function Result({ state }: { state: ClaimFormState }) {
  if (!state.error && !state.message) return null;
  return (
    <p role="status" className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>
      {state.error ?? state.message}
    </p>
  );
}

type Step = { to: "approved" | "rejected" | "collected" | "completed"; label: string; tone?: "solid" | "outline" };

/** 상태 전환 버튼 묶음 — 메모는 거절 시 필수, 그 외에는 선택. */
export function ClaimStatusForm({ claimId, steps, hint }: { claimId: string; steps: Step[]; hint: string }) {
  const [state, action, pending] = useActionState<ClaimFormState, FormData>(changeClaimStatus, {});

  return (
    <form action={action} className="flex flex-col gap-3 rounded-field border border-line px-5 py-4">
      <input type="hidden" name="claimId" value={claimId} />
      <p className="text-[13px] text-muted">{hint}</p>
      <div className="flex flex-wrap items-end gap-2">
        <FormField label="메모 (거절 시 필수)" className="min-w-[240px] flex-1">
          <BoxField name="note" maxLength={500} placeholder="처리 메모 · 거절 사유" />
        </FormField>
        {steps.map((step) => (
          <Button key={step.to} type="submit" name="to" value={step.to} size="md" tone={step.tone ?? "solid"} disabled={pending}>
            {step.label}
          </Button>
        ))}
      </div>
      <Result state={state} />
    </form>
  );
}

/** 반품 환불 실행 — 견적의 결제수단 환불액을 함께 보내 서버에서 다시 대조한다. */
export function ClaimRefundForm({
  claimId,
  expectedCash,
  defaultRestock,
  disabledReason,
}: {
  claimId: string;
  expectedCash: number;
  defaultRestock: boolean;
  disabledReason?: string;
}) {
  const [state, action, pending] = useActionState<ClaimFormState, FormData>(executeClaimRefund, {});
  const [restock, setRestock] = useState(defaultRestock);
  const [confirm, setConfirm] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-3 rounded-field border border-line px-5 py-4">
      <input type="hidden" name="claimId" value={claimId} />
      <input type="hidden" name="expectedCash" value={expectedCash} />
      <label className="flex items-center gap-2 text-[14px] text-ink">
        <Checkbox name="restock" checked={restock} onChange={(event) => setRestock(event.target.checked)} />
        반품 상품을 재고로 되돌림 (불량이면 해제)
      </label>
      <label className="flex items-center gap-2 text-[14px] text-ink">
        <Checkbox name="confirm" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />
        위 환불 금액을 확인했습니다. 실행하면 토스페이먼츠 부분취소가 즉시 요청됩니다.
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="md" disabled={pending || !confirm || Boolean(disabledReason)}>
          {pending ? "환불 중…" : "환불 실행"}
        </Button>
        {disabledReason && <p className="text-[13px] text-sale">{disabledReason}</p>}
      </div>
      <Result state={state} />
    </form>
  );
}
