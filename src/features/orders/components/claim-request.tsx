"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { requestClaim } from "@/features/orders/claim-actions";
import { BANKS } from "@/features/payments/banks";

/**
 * 교환 · 반품 신청 폼 — 배송중 · 배송완료 주문 상세에서 연다.
 * 반품 환불액은 관리자 회수 확인 후 확정된다 (화면에는 안내만).
 */
type Item = { id: string; productName: string; optionLabel: string | null; quantity: number; returnable: number };

const REASONS = [
  { id: "change_of_mind", label: "단순 변심 (배송비 고객 부담)" },
  { id: "defect", label: "상품 불량" },
  { id: "wrong_item", label: "오배송" },
] as const;

export function ClaimRequest({
  orderNo,
  items,
  needsRefundAccount,
  returnFee,
}: {
  orderNo: string;
  items: Item[];
  needsRefundAccount: boolean;
  returnFee: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [claimType, setClaimType] = useState<"return" | "exchange">("return");
  const [reasonType, setReasonType] = useState<(typeof REASONS)[number]["id"]>("change_of_mind");
  const [detail, setDetail] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [bank, setBank] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [holderName, setHolderName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const limitOf = (item: Item) => (claimType === "return" ? item.returnable : item.quantity);

  const toggle = (item: Item) =>
    setPicked((current) => {
      const next = { ...current };
      if (next[item.id]) delete next[item.id];
      else if (limitOf(item) > 0) next[item.id] = 1;
      return next;
    });

  const submit = () =>
    startTransition(async () => {
      const result = await requestClaim({
        orderNo,
        claimType,
        reasonType,
        reasonDetail: detail,
        items: Object.entries(picked).map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        refundAccount: claimType === "return" && needsRefundAccount ? { bank, accountNumber, holderName } : undefined,
      });
      setMessage(result.message);
      if (result.ok) {
        setOpen(false);
        setPicked({});
        router.refresh();
      }
    });

  if (!open) {
    return (
      <div className="flex flex-col items-end gap-2">
        <Button size="sm" tone="outline" onClick={() => setOpen(true)}>
          교환/반품 신청
        </Button>
        {message && <p className="text-[13px] text-ink">{message}</p>}
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-4 rounded-field border border-line p-5">
      <p className="text-[14px] font-bold text-ink">교환/반품 신청</p>

      <div className="flex flex-wrap gap-4 text-[14px] text-ink">
        {(["return", "exchange"] as const).map((type) => (
          <label key={type} className="flex items-center gap-2">
            <Checkbox
              shape="circle"
              checked={claimType === type}
              onChange={() => {
                setClaimType(type);
                setPicked({});
              }}
            />
            {type === "return" ? "반품 (환불)" : "교환"}
          </label>
        ))}
      </div>

      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const limit = limitOf(item);
          const quantity = picked[item.id];
          return (
            <li key={item.id} className="flex items-center gap-3 text-[14px] text-ink">
              <Checkbox checked={Boolean(quantity)} disabled={limit === 0} onChange={() => toggle(item)} />
              <span className="flex-1">
                {item.productName}
                {item.optionLabel ? ` · ${item.optionLabel}` : ""}
                {limit === 0 && <span className="ml-2 text-muted">(반품 완료)</span>}
              </span>
              {quantity && (
                <QuantityStepper
                  value={quantity}
                  onDecrease={() => setPicked((c) => ({ ...c, [item.id]: Math.max(1, quantity - 1) }))}
                  onIncrease={() => setPicked((c) => ({ ...c, [item.id]: Math.min(limit, quantity + 1) }))}
                />
              )}
            </li>
          );
        })}
      </ul>

      <SelectField
        aria-label="사유"
        value={reasonType}
        onChange={(event) => setReasonType(event.target.value as (typeof REASONS)[number]["id"])}
      >
        {REASONS.map((reason) => (
          <option key={reason.id} value={reason.id}>
            {reason.label}
          </option>
        ))}
      </SelectField>
      <BoxField
        aria-label="상세 사유"
        placeholder="상세 사유 (선택)"
        value={detail}
        onChange={(event) => setDetail(event.target.value)}
      />

      {claimType === "return" && needsRefundAccount && (
        <div className="grid gap-2 md:grid-cols-3">
          <SelectField aria-label="환불 은행" value={bank} onChange={(event) => setBank(event.target.value)}>
            <option value="">환불 은행 선택</option>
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
          <BoxField aria-label="예금주" placeholder="예금주" value={holderName} onChange={(event) => setHolderName(event.target.value)} />
        </div>
      )}

      <p className="text-[13px] text-muted">
        단순 변심 반품은 반품배송비 {returnFee.toLocaleString("ko-KR")}원이 차감되며, 무료배송으로 받은 주문은 최초 배송비가 함께
        차감될 수 있습니다. 쿠폰 할인액은 반품 상품 금액 비율만큼 차감됩니다. 최종 환불액은 상품 회수 확인 후 안내드립니다.
      </p>

      {message && (
        <p role="alert" className="text-[13px] text-sale">
          {message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" tone="muted" onClick={() => setOpen(false)} disabled={pending}>
          닫기
        </Button>
        <Button size="sm" tone="solid" onClick={submit} disabled={pending || Object.keys(picked).length === 0}>
          신청하기
        </Button>
      </div>
    </div>
  );
}
