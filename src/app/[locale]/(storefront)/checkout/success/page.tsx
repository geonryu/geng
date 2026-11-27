import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Container } from "@/components/layout/container";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { SuccessState } from "@/components/ui/success-state";
import { getCurrentMember } from "@/features/account/queries";
import { bankName } from "@/features/payments/banks";
import { confirmOrderPayment } from "@/features/payments/service";
import { loginPath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = {
  title: "결제 결과 | Gen.G Online Store",
};

/**
 * 토스 결제 successUrl. 쿼리(paymentKey · orderId · amount)는 신뢰하지 않는다 —
 * confirmOrderPayment() 가 주문 금액과 대조한 뒤에만 승인 API 를 호출한다.
 * 새로고침해도 이미 처리된 결과를 다시 보여줄 뿐 이중 승인되지 않는다.
 */
export default async function CheckoutSuccessPage(props: PageProps<"/[locale]/checkout/success">) {
  const search = await props.searchParams;
  const paymentKey = typeof search.paymentKey === "string" ? search.paymentKey : "";
  const orderNo = typeof search.orderId === "string" ? search.orderId : "";
  const amount = Number(typeof search.amount === "string" ? search.amount : NaN);

  const member = await getCurrentMember();
  if (!member) {
    const query = new URLSearchParams({ paymentKey, orderId: orderNo, amount: String(amount) });
    redirect(await loginPath(`/checkout/success?${query.toString()}`));
  }

  const outcome =
    paymentKey && orderNo
      ? await confirmOrderPayment({ memberId: member.id, orderNo, paymentKey, amount })
      : ({ kind: "failed", code: "INVALID_REQUEST", message: "결제 정보가 올바르지 않습니다." } as const);

  return (
    <Container className="py-[100px]">
      {outcome.kind === "paid" && (
        <SuccessState title="결제가 완료되었습니다" description={`주문번호 ${outcome.orderNo}`}>
          <Actions />
        </SuccessState>
      )}

      {outcome.kind === "awaiting_deposit" && (
        <SuccessState
          title="입금을 기다리고 있습니다"
          description={`주문번호 ${outcome.orderNo}`}
          info={`입금 기한 ${kstDateTime(outcome.virtualAccount.dueDate)}까지 입금하지 않으면 주문이 자동 취소됩니다.`}
        >
          <NoticeBox
            title="입금 계좌"
            items={[
              `${bankName(outcome.virtualAccount.bankCode)} ${outcome.virtualAccount.accountNumber}`,
              `예금주 ${outcome.virtualAccount.customerName || "토스페이먼츠"}`,
            ]}
          />
          <Actions />
        </SuccessState>
      )}

      {outcome.kind === "failed" && (
        <div className="mx-auto flex max-w-[550px] flex-col items-center gap-6 text-center">
          <h1 className="text-[24px] font-bold text-ink">결제를 완료하지 못했습니다</h1>
          <p className="text-[16px] text-muted">{outcome.message}</p>
          <p className="text-[13px] text-muted">오류 코드 {outcome.code}</p>
          <LocaleLink href="/cart" className={buttonClass({ tone: "solid", size: "md", className: "w-[267px]" })}>
            장바구니로 돌아가기
          </LocaleLink>
        </div>
      )}
    </Container>
  );
}

function Actions() {
  return (
    <div className="flex w-full flex-col gap-3 sm:flex-row">
      <LocaleLink href="/" className={buttonClass({ tone: "outline", size: "md", className: "flex-1" })}>
        계속 쇼핑하기
      </LocaleLink>
      <LocaleLink href="/mypage/orders" className={buttonClass({ tone: "solid", size: "md", className: "flex-1" })}>
        주문 내역 보기
      </LocaleLink>
    </div>
  );
}
