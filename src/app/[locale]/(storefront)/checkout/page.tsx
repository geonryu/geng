import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { getCurrentMember, listAddresses } from "@/features/account/queries";
import { getCart } from "@/features/cart/queries";
import { CheckoutForm } from "@/features/checkout/components/checkout-form";
import { shippingFeeFor } from "@/features/checkout/pricing";
import { getPointBalance, listMemberCoupons } from "@/features/rewards/queries";
import { loginPath } from "@/i18n/server";

export const metadata: Metadata = {
  title: "주문서 | Gen.G Online Store",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 주문서 — **Figma 시안 없음**. 장바구니(node 277:7571)와 같은 폭·표 위계를 따른다.
 *
 * `?items=` 로 넘어온 장바구니 항목만 주문한다. 여기서 보이는 금액은 현재 가격 기준의 예상치이고,
 * 결제 금액은 결제하기를 누를 때 create_order() 가 다시 계산한다.
 */
export default async function CheckoutPage(props: PageProps<"/[locale]/checkout">) {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/checkout"));

  const search = await props.searchParams;
  const raw = typeof search.items === "string" ? search.items : "";
  const ids = raw.split(",").filter((id) => UUID.test(id));

  const [cart, addresses, coupons, pointBalance] = await Promise.all([
    getCart(member.id),
    listAddresses(member.id),
    listMemberCoupons(member.id),
    getPointBalance(member.id),
  ]);
  const lines = cart.filter((line) => ids.includes(line.id) && line.purchasable);

  const itemsAmount = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const shippingAmount = shippingFeeFor(itemsAmount);
  const address = addresses.find((item) => item.isDefault) ?? addresses[0] ?? null;

  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "장바구니", href: "/cart" },
          { label: "주문서" },
        ]}
      />

      <h1 className="text-[24px] font-bold text-ink">주문서</h1>

      {lines.length === 0 ? (
        <EmptyState
          message="주문할 상품이 없습니다. 장바구니에서 다시 선택해주세요."
          action={{ label: "장바구니로 가기", href: "/cart" }}
        />
      ) : (
        <CheckoutForm
          lines={lines}
          itemsAmount={itemsAmount}
          shippingAmount={shippingAmount}
          customerKey={member.id}
          coupons={coupons.filter((coupon) => coupon.usable)}
          pointBalance={pointBalance}
          customer={{ name: member.name, email: member.email, phone: member.phone ?? "" }}
          defaultRecipient={
            address
              ? {
                  name: address.recipient,
                  phone: address.phone ?? member.phone ?? "",
                  postcode: address.postcode,
                  address: address.address,
                  addressDetail: address.addressDetail ?? "",
                }
              : {
                  name: member.name,
                  phone: member.phone ?? "",
                  postcode: member.postcode ?? "",
                  address: member.address ?? "",
                  addressDetail: member.addressDetail ?? "",
                }
          }
        />
      )}
    </Container>
  );
}
