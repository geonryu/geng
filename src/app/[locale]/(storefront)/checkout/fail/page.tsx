import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";

export const metadata: Metadata = {
  title: "결제 실패 | Gen.G Online Store",
};

/**
 * 토스 결제 failUrl — 결제창에서 취소했거나 결제가 거절된 경우.
 * 돈은 움직이지 않았다. 주문은 결제대기로 남았다가 만료 잡이 정리하며 재고를 돌려놓는다.
 */
export default async function CheckoutFailPage(props: PageProps<"/[locale]/checkout/fail">) {
  const search = await props.searchParams;
  const code = typeof search.code === "string" ? search.code : "UNKNOWN";
  const message =
    typeof search.message === "string" ? search.message : "결제가 완료되지 않았습니다.";
  const canceledByUser = code === "PAY_PROCESS_CANCELED" || code === "USER_CANCEL";

  return (
    <Container className="py-[100px]">
      <div className="mx-auto flex max-w-[550px] flex-col items-center gap-6 text-center">
        <h1 className="text-[24px] font-bold text-ink">
          {canceledByUser ? "결제를 취소했습니다" : "결제에 실패했습니다"}
        </h1>
        <p className="text-[16px] text-muted">{message}</p>
        {!canceledByUser && <p className="text-[13px] text-muted">오류 코드 {code}</p>}
        <LocaleLink href="/cart" className={buttonClass({ tone: "solid", size: "md", className: "w-[267px]" })}>
          장바구니로 돌아가기
        </LocaleLink>
      </div>
    </Container>
  );
}
