import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { SuccessState } from "@/components/ui/success-state";
import { localePath } from "@/i18n/server";
import { getCurrentMember } from "@/features/account/queries";

export const metadata: Metadata = {
  title: "회원 가입 완료 | Gen.G Online Store",
};

/** 회원가입 완료 — Figma 최종화면 / 회원가입완료_PC (node 277:5909), 구성은 SuccessState */
export default async function SignupCompletePage() {
  // 가입 직후 세션으로 본인 정보를 읽는다. 세션이 없으면(직접 URL 진입 등)
  // 보여줄 게 없으므로 로그인으로 보낸다.
  const member = await getCurrentMember();
  if (!member) redirect(await localePath("/login"));

  const memberId = member.loginId;
  const email = member.email;

  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb
        items={[{ label: "홈", href: "/" }, { label: "회원 가입 완료" }]}
      />

      <SuccessState
        title="회원가입 완료"
        description={
          <>
            <p>
              {memberId}님(아이디)의 회원가입이
              <br />
              성공적으로 완료되었습니다.
            </p>
            <p className="text-[14px] text-muted">
              <span className="text-ink">{email}</span>
              <br />
              위 주소로 주문·배송 안내를 보내드립니다.
            </p>
          </>
        }
        info="지금 바로 쇼핑을 시작하실 수 있습니다."
      >
        <div className="flex gap-2">
          <LocaleLink
            href="/"
            className={buttonClass({ tone: "outline-strong", size: "md" })}
          >
            쇼핑하러 가기
          </LocaleLink>
          <LocaleLink
            href="/mypage"
            className={buttonClass({ tone: "solid", size: "md" })}
          >
            마이페이지로 가기
          </LocaleLink>
        </div>
      </SuccessState>
    </Container>
  );
}
