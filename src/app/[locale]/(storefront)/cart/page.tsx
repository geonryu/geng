import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { getCurrentMember } from "@/features/account/queries";
import { CartView } from "@/features/cart/components/cart-view";
import { getCart } from "@/features/cart/queries";
import { loginPath } from "@/i18n/server";

export const metadata: Metadata = {
  title: "장바구니 | Gen.G Online Store",
};

/**
 * 장바구니 — Figma 최종화면 / 장바구니(상품있음)_PC (node 277:7571),
 * 장바구니(상품없음)_PC (node 277:6229), 장바구니_MO (node 290:16423)
 *
 * 국내샵은 회원만 구매한다 — 비로그인은 proxy 와 여기서 로그인으로 보낸다.
 */
export default async function CartPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/cart"));

  const lines = await getCart(member.id);

  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb items={[{ label: "홈", href: "/" }, { label: "장바구니" }]} />
      {/* 서버 데이터가 바뀌면(새로고침·실패 복구) 화면 상태를 새로 잡는다 */}
      <CartView key={lines.map((line) => `${line.id}:${line.quantity}`).join("|")} initialLines={lines} />
    </Container>
  );
}
