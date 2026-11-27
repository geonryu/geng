"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { issueCouponToAll, issueCouponToMembers, type PromoFormState } from "@/features/promotions/actions";

function Result({ state }: { state: PromoFormState }) {
  if (!state.error && !state.message) return null;
  return (
    <p role="status" className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>
      {state.error ?? state.message}
    </p>
  );
}

/** 전체 회원 발급 — 이미 보유한 회원은 건너뛰므로 여러 번 눌러도 중복 발급되지 않는다. */
export function IssueAllForm({ couponId }: { couponId: string }) {
  const [state, action, pending] = useActionState<PromoFormState, FormData>(issueCouponToAll, {});
  return (
    <form action={action} className="flex flex-col gap-3 rounded-field border border-line px-5 py-4">
      <input type="hidden" name="id" value={couponId} />
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-[13px] text-muted">
          지금 가입되어 있는 모든 회원에게 1장씩 발급합니다. 이미 받은 회원은 건너뜁니다.
        </p>
        <Button type="submit" size="md" disabled={pending}>
          {pending ? "발급 중…" : "전체 회원에게 발급"}
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

/** 지정 회원 발급 — 아이디 목록 */
export function IssueTargetedForm({ couponId }: { couponId: string }) {
  const [state, action, pending] = useActionState<PromoFormState, FormData>(issueCouponToMembers, {});
  return (
    <form action={action} className="flex flex-col gap-3 rounded-field border border-line px-5 py-4">
      <input type="hidden" name="id" value={couponId} />
      <FormField label="회원 아이디 (줄바꿈 · 쉼표로 구분, 최대 1,000명)" required>
        <textarea
          name="loginIds"
          rows={5}
          required
          className="w-full rounded-field border border-line bg-white px-5 py-[14px] text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
          placeholder={"geng0001\ngeng0002"}
        />
      </FormField>
      <div className="flex items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {pending ? "발급 중…" : "지정 회원에게 발급"}
        </Button>
        <Result state={state} />
      </div>
    </form>
  );
}
