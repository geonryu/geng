"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { saveShopSettings, type PromoFormState } from "@/features/promotions/actions";
import type { ShopSettings } from "@/features/promotions/queries";

/** 쇼핑몰 설정 (ADM-CONF-001) — shop_settings 단일 행. */
export function ShopSettingsForm({ settings }: { settings: ShopSettings }) {
  const [state, action, pending] = useActionState<PromoFormState, FormData>(saveShopSettings, {});

  return (
    <form action={action} className="flex flex-col gap-5 rounded-field border border-line p-5">
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="구매 적립률 (%, 0~50 · 배송완료 시 결제금액 기준)" required>
          <BoxField name="point_earn_rate" type="number" min={0} max={50} step={0.01} defaultValue={settings.point_earn_rate} required />
        </FormField>
        <FormField label="최소 결제금액 (원, 100 이상 · 적립금으로 전액 결제 불가)" required>
          <BoxField name="min_payment_amount" type="number" min={100} step={1} defaultValue={settings.min_payment_amount} required />
        </FormField>
        <FormField label="반품배송비 (원, 단순변심 반품 시 편도 차감)" required>
          <BoxField name="return_fee" type="number" min={0} step={1} defaultValue={settings.return_fee} required />
        </FormField>
        <FormField label="교환배송비 (원, 왕복)" required>
          <BoxField name="exchange_fee" type="number" min={0} step={1} defaultValue={settings.exchange_fee} required />
        </FormField>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="md" disabled={pending}>
          {pending ? "저장 중…" : "저장"}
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
