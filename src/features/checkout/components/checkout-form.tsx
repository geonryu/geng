"use client";

import Image from "next/image";
import Script from "next/script";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { NoticeBox } from "@/components/ui/notice-box";
import { SelectField } from "@/components/ui/select-field";
import { SummaryBar } from "@/components/ui/summary-bar";
import { BoxField, TextField } from "@/components/ui/text-field";
import type { CartLine } from "@/features/cart/types";
import { previewCheckout, startCheckout, type CheckoutPreview } from "@/features/checkout/actions";
import { couponBenefitText } from "@/features/rewards/format";
import type { MemberCoupon } from "@/features/rewards/queries";
import { localeHref } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";
import { formatWon } from "@/lib/utils/price";

/**
 * 주문서 폼 + 토스페이먼츠 결제위젯 (v2 standard SDK).
 *
 * 1. 화면에 예상 금액으로 결제위젯을 그린다 (클라이언트 키만 쓴다).
 * 2. 결제하기 → startCheckout() 이 주문을 만들고 서버가 계산한 금액을 돌려준다.
 * 3. 서버 금액이 화면 금액과 다르면(그 사이 가격 변경) 위젯 금액을 고치고 다시 확인받는다.
 * 4. requestPayment() → 토스 결제창 → successUrl 에서 서버가 금액을 대조하고 승인한다.
 */
const TOSS_SDK = "https://js.tosspayments.com/v2/standard";

type Recipient = {
  name: string;
  phone: string;
  postcode: string;
  address: string;
  addressDetail: string;
};

type TossWidgets = {
  setAmount(amount: { currency: "KRW"; value: number }): Promise<void>;
  renderPaymentMethods(options: { selector: string; variantKey?: string }): Promise<unknown>;
  renderAgreement(options: { selector: string; variantKey?: string }): Promise<unknown>;
  requestPayment(options: {
    orderId: string;
    orderName: string;
    successUrl: string;
    failUrl: string;
    customerEmail?: string;
    customerName?: string;
    customerMobilePhone?: string;
  }): Promise<void>;
};

declare global {
  interface Window {
    TossPayments?: (clientKey: string) => { widgets(options: { customerKey: string }): TossWidgets };
  }
}

const CLIENT_KEY = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? "";

export function CheckoutForm({
  lines,
  itemsAmount,
  shippingAmount,
  customerKey,
  coupons,
  pointBalance,
  customer,
  defaultRecipient,
}: {
  lines: CartLine[];
  itemsAmount: number;
  shippingAmount: number;
  customerKey: string;
  coupons: MemberCoupon[];
  pointBalance: number;
  customer: { name: string; email: string; phone: string };
  defaultRecipient: Recipient;
}) {
  const locale = useLocale();
  const [recipient, setRecipient] = useState<Recipient>(defaultRecipient);
  const [memo, setMemo] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [widgetReady, setWidgetReady] = useState(false);
  const [amount, setAmount] = useState(itemsAmount + shippingAmount);
  const [couponId, setCouponId] = useState("");
  const [pointsInput, setPointsInput] = useState("");
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const cartItemIds = lines.map((line) => line.id);

  const [pending, startTransition] = useTransition();
  const widgets = useRef<TossWidgets | null>(null);
  // 가격 변경 안내 뒤 다시 누르면 방금 만든 주문(재고 선점됨)을 그대로 결제한다.
  const pendingOrder = useRef<{ orderNo: string; amount: number; orderName: string } | null>(null);

  // 쿠폰 · 적립금이 바뀌면 DB 계산식으로 다시 미리보기 → 결제위젯 금액도 맞춘다.
  const refreshPreview = (nextCouponId: string, nextPoints: number) => {
    pendingOrder.current = null;
    startTransition(async () => {
      const result = await previewCheckout({
        cartItemIds,
        memberCouponId: nextCouponId || null,
        points: nextPoints,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setPreview(result.preview);
      setPointsInput(result.preview.pointsUsed > 0 ? String(result.preview.pointsUsed) : "");
      setMessage(result.preview.couponError);
      setAmount(result.preview.totalAmount);
      await widgets.current?.setAmount({ currency: "KRW", value: result.preview.totalAmount });
    });
  };

  useEffect(() => {
    if (!sdkReady || widgets.current || !window.TossPayments || !CLIENT_KEY) return;
    const instance = window.TossPayments(CLIENT_KEY).widgets({ customerKey });
    widgets.current = instance;
    (async () => {
      await instance.setAmount({ currency: "KRW", value: itemsAmount + shippingAmount });
      await Promise.all([
        instance.renderPaymentMethods({ selector: "#toss-payment-methods", variantKey: "DEFAULT" }),
        instance.renderAgreement({ selector: "#toss-agreement", variantKey: "AGREEMENT" }),
      ]);
      setWidgetReady(true);
    })().catch(() => setMessage("결제수단을 불러오지 못했습니다. 새로고침 후 다시 시도해주세요."));
  }, [sdkReady, customerKey, itemsAmount, shippingAmount]);

  const update = (key: keyof Recipient) => (value: string) => {
    pendingOrder.current = null; // 배송지가 바뀌면 새 주문으로 만든다
    setRecipient((current) => ({ ...current, [key]: value }));
  };

  const pay = () => {
    const instance = widgets.current;
    if (!instance || !widgetReady) return;
    startTransition(async () => {
      const reused = pendingOrder.current;
      pendingOrder.current = null;
      const result = reused
        ? ({ ok: true, ...reused } as const)
        : await startCheckout({
            cartItemIds,
            recipient: { ...recipient, memo },
            agreed: agreed as true,
            memberCouponId: preview && preview.couponDiscount > 0 ? couponId || null : null,
            points: preview?.pointsUsed ?? 0,
          });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }

      if (result.amount !== amount) {
        pendingOrder.current = { orderNo: result.orderNo, amount: result.amount, orderName: result.orderName };
        // 가격이 바뀌었다 — 바뀐 금액을 보여주고 한 번 더 누르게 한다.
        // 다시 누르면 이 주문을 그대로 쓰고, 끝내 결제하지 않으면 30분 뒤 만료(재고 복원)된다.
        await instance.setAmount({ currency: "KRW", value: result.amount });
        setAmount(result.amount);
        setMessage(`상품 가격이 바뀌어 결제 금액이 ${formatWon(result.amount)}원으로 변경되었습니다. 확인 후 다시 결제해주세요.`);
        return;
      }

      setMessage(null);
      const origin = window.location.origin;
      try {
        await instance.requestPayment({
          orderId: result.orderNo,
          orderName: result.orderName,
          successUrl: `${origin}${localeHref(locale, "/checkout/success")}`,
          failUrl: `${origin}${localeHref(locale, "/checkout/fail")}`,
          customerEmail: customer.email,
          customerName: customer.name,
          customerMobilePhone: customer.phone || undefined,
        });
      } catch {
        // 결제창을 닫은 경우 등. 주문은 결제대기로 남았다가 30분 뒤 만료된다.
        setMessage("결제가 완료되지 않았습니다. 다시 시도해주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-[50px]">
      <Script src={TOSS_SDK} strategy="afterInteractive" onReady={() => setSdkReady(true)} />

      {/* 주문 상품 */}
      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold text-ink">주문 상품 {lines.length}건</h2>
        <ul className="flex flex-col border-t border-ink">
          {lines.map((line) => (
            <li key={line.id} className="flex items-center gap-4 border-b border-line py-4">
              <div className="relative size-[76px] shrink-0">
                <Image src={line.imageSrc} alt="" fill sizes="76px" className="object-cover" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="text-[14px] font-bold text-ink">{line.name}</p>
                {line.option && <p className="text-[13px] text-muted">옵션 : {line.option}</p>}
                <p className="text-[13px] text-muted">수량 {line.quantity}개</p>
              </div>
              <p className="shrink-0 text-[15px] font-bold text-ink">
                {formatWon(line.price * line.quantity)}원
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* 배송지 */}
      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold text-ink">배송지</h2>
        <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          <TextField label="받는 분" value={recipient.name} onValueChange={update("name")} autoComplete="name" />
          <TextField
            label="연락처"
            value={recipient.phone}
            onValueChange={update("phone")}
            inputMode="tel"
            autoComplete="tel"
          />
          <TextField
            label="우편번호"
            value={recipient.postcode}
            onValueChange={update("postcode")}
            inputMode="numeric"
            autoComplete="postal-code"
          />
          <TextField label="주소" value={recipient.address} onValueChange={update("address")} autoComplete="address-line1" />
          <TextField
            label="상세주소"
            value={recipient.addressDetail}
            onValueChange={update("addressDetail")}
            autoComplete="address-line2"
          />
          <TextField label="배송 메모 (선택)" value={memo} onValueChange={setMemo} />
        </div>
      </section>

      {/* 할인 — 쿠폰 1장 + 적립금. 금액은 DB 미리보기(preview_order_amount) 결과만 쓴다 */}
      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold text-ink">할인</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label={`쿠폰 (보유 ${coupons.length}장)`}>
            <SelectField
              aria-label="쿠폰 선택"
              value={couponId}
              disabled={pending || coupons.length === 0}
              onChange={(event) => {
                setCouponId(event.target.value);
                refreshPreview(event.target.value, Number(pointsInput) || 0);
              }}
            >
              <option value="">{coupons.length === 0 ? "사용 가능한 쿠폰이 없습니다" : "쿠폰 선택 안 함"}</option>
              {coupons.map((coupon) => (
                <option key={coupon.id} value={coupon.id}>
                  {coupon.name} · {couponBenefitText(coupon)}
                  {coupon.minOrderAmount > 0 ? ` · ${formatWon(coupon.minOrderAmount)}원 이상` : ""}
                </option>
              ))}
            </SelectField>
          </FormField>
          <FormField label={`적립금 (보유 ${formatWon(preview?.pointsBalance ?? pointBalance)}원)`}>
            <div className="flex gap-2">
              <BoxField
                aria-label="사용할 적립금"
                inputMode="numeric"
                placeholder="0"
                value={pointsInput}
                disabled={pending || pointBalance <= 0}
                onChange={(event) => setPointsInput(event.target.value.replace(/[^0-9]/g, ""))}
                onBlur={() => refreshPreview(couponId, Number(pointsInput) || 0)}
              />
              <Button
                size="md"
                tone="outline"
                className="shrink-0"
                disabled={pending || pointBalance <= 0}
                onClick={() => refreshPreview(couponId, pointBalance)}
              >
                전액 사용
              </Button>
            </div>
          </FormField>
        </div>
      </section>

      {/* 결제 금액 */}
      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold text-ink">결제 금액</h2>
        <SummaryBar
          cells={[
            { label: "상품 금액", amount: formatWon(preview?.itemsAmount ?? itemsAmount) },
            { label: "배송비", amount: formatWon(preview?.shippingAmount ?? shippingAmount) },
            { label: "최종 결제 금액", amount: formatWon(amount), emphasis: true },
          ]}
        />
        {preview && (preview.couponDiscount > 0 || preview.pointsUsed > 0) && (
          <p className="text-right text-[13px] text-muted">
            쿠폰 할인 −{formatWon(preview.couponDiscount)}원 · 적립금 사용 −{formatWon(preview.pointsUsed)}원 적용
          </p>
        )}
      </section>

      {/* 결제수단 — 토스 결제위젯이 그린다 */}
      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold text-ink">결제수단</h2>
        {CLIENT_KEY ? (
          <>
            <div id="toss-payment-methods" />
            <div id="toss-agreement" />
          </>
        ) : (
          <NoticeBox title="결제 연동 준비 중" items={["NEXT_PUBLIC_TOSS_CLIENT_KEY 가 설정되지 않았습니다."]} />
        )}
      </section>

      <FormField label="주문 동의" required>
        <label className="flex items-start gap-2 text-[14px] text-ink">
          <Checkbox checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
          <span>
            주문 상품의 상품명·가격·배송정보를 확인했으며, 결제 진행 및 이용약관·개인정보처리방침,
            교환·반품 정책(주문제작 상품 청약철회 제한 포함)에 동의합니다.
          </span>
        </label>
      </FormField>

      <div className="flex flex-col items-end gap-3">
        {message && (
          <p role="alert" className="text-[13px] text-sale">
            {message}
          </p>
        )}
        <Button
          size="md"
          tone="solid"
          className="w-full sm:w-[267px]"
          disabled={!widgetReady || !agreed || pending}
          onClick={pay}
        >
          {formatWon(amount)}원 결제하기
        </Button>
      </div>
    </div>
  );
}
