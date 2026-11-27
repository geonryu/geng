"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { cancelMyOrder } from "@/features/orders/actions";
import { BANKS } from "@/features/payments/banks";

/**
 * 주문 취소 버튼 — 출고 준비 전까지만 보인다.
 * 가상계좌로 입금된 주문은 환불 계좌를 받는다. 계좌는 토스 취소 요청에만 쓰고 저장하지 않는다.
 */
export function CancelOrder({ orderNo, needsRefundAccount }: { orderNo: string; needsRefundAccount: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bank, setBank] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [holderName, setHolderName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await cancelMyOrder({
        orderNo,
        refundAccount: needsRefundAccount ? { bank, accountNumber, holderName } : undefined,
      });
      setMessage(result.message);
      if (result.ok) {
        setOpen(false);
        router.refresh();
      }
    });

  if (!open) {
    return (
      <div className="flex flex-col items-end gap-2">
        <Button size="sm" tone="outline" onClick={() => setOpen(true)}>
          주문 취소
        </Button>
        {message && <p className="text-[13px] text-ink">{message}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-field border border-line p-5">
      <p className="text-[14px] font-bold text-ink">주문을 취소할까요?</p>
      <p className="text-[13px] text-muted">
        결제 금액 전액이 취소됩니다. 카드·간편결제는 카드사 처리에 따라 영업일 기준 3~7일이 걸릴 수 있습니다.
      </p>

      {needsRefundAccount && (
        <div className="grid gap-2 md:grid-cols-3">
          <SelectField aria-label="환불 은행" value={bank} onChange={(event) => setBank(event.target.value)}>
            <option value="">은행 선택</option>
            {BANKS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </SelectField>
          <BoxField
            aria-label="환불 계좌번호"
            placeholder="계좌번호 (숫자만)"
            inputMode="numeric"
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
          />
          <BoxField
            aria-label="예금주"
            placeholder="예금주"
            value={holderName}
            onChange={(event) => setHolderName(event.target.value)}
          />
        </div>
      )}

      {message && (
        <p role="alert" className="text-[13px] text-sale">
          {message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" tone="muted" onClick={() => setOpen(false)} disabled={pending}>
          닫기
        </Button>
        <Button size="sm" tone="solid" onClick={submit} disabled={pending}>
          취소 확정
        </Button>
      </div>
    </div>
  );
}
