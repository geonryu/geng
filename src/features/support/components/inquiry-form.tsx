"use client";

import { useActionState, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { createInquiry, type InquiryFormState } from "@/features/support/actions";
import { TextArea } from "@/features/support/components/text-area";
import { SUPPORT_CATEGORIES } from "@/features/support/types";

/** 1:1 문의 작성 — 회원 전용. 주문 문의는 본인 주문번호를 고를 수 있다. */
export function InquiryForm({ orders }: { orders: { orderNo: string; orderName: string; createdAt: string }[] }) {
  const [state, action, pending] = useActionState<InquiryFormState, FormData>(createInquiry, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-5 rounded-field border border-line p-5 lg:p-8">
      <h2 className="text-[16px] font-bold text-ink">문의 작성</h2>

      <div className="grid gap-5 md:grid-cols-2">
        <FormField label="문의 유형" required>
          <SelectField name="category" defaultValue="" required>
            <option value="" disabled>
              선택해 주세요
            </option>
            {SUPPORT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </SelectField>
        </FormField>

        <FormField label="주문번호 (선택)">
          <SelectField name="orderNo" defaultValue="">
            <option value="">주문과 관계없는 문의</option>
            {orders.map((order) => (
              <option key={order.orderNo} value={order.orderNo}>
                {order.createdAt.slice(0, 10).replace(/-/g, ".")} · {order.orderName} ({order.orderNo})
              </option>
            ))}
          </SelectField>
        </FormField>
      </div>

      <FormField label="제목" required>
        <BoxField name="title" maxLength={100} required placeholder="제목을 입력해 주세요" />
      </FormField>

      <FormField label="문의 내용" required>
        <TextArea
          name="body"
          minLength={5}
          maxLength={3000}
          required
          placeholder="문의 내용을 자세히 적어주시면 빠르게 답변드리겠습니다."
        />
      </FormField>

      {(state.error || state.message) && (
        <p role="status" className={`text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>
          {state.error ?? state.message}
        </p>
      )}

      <div className="flex justify-center">
        <Button type="submit" size="lg" className="w-full max-w-[300px]" disabled={pending}>
          {pending ? "등록 중…" : "문의 등록"}
        </Button>
      </div>
    </form>
  );
}
