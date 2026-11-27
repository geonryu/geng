import type { Metadata } from "next";

import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StaticPage } from "@/features/legal/components/static-page";

export const metadata: Metadata = {
  title: "회사소개 | Gen.G Online Store",
};

/** 회사소개 — 푸터 링크 대상. 확정된 사실(운영사 · 스토어 성격)만 적는다. */
export default function AboutPage() {
  return (
    <StaticPage title="회사소개" lead="Gen.G 공식 온라인 스토어">
      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold">Gen.G Online Store</h2>
        <p>
          Gen.G Online Store는 Gen.G Esports의 공식 온라인 스토어입니다. 프로팀 유니폼과 공식 굿즈, GenRang 캐릭터
          상품, 협업 컬렉션을 팬 여러분께 직접 선보입니다.
        </p>
        <p>경기장 밖에서도 팀과 함께할 수 있도록, 공식 상품을 믿고 구매할 수 있는 곳을 만들어 가겠습니다.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold">운영사</h2>
        <dl className="flex flex-col gap-2">
          <div className="flex gap-6">
            <dt className="w-[70px] shrink-0 font-bold">상호</dt>
            <dd className="text-muted">케이에스브이이스포츠코리아 주식회사</dd>
          </div>
          <div className="flex gap-6">
            <dt className="w-[70px] shrink-0 font-bold">고객센터</dt>
            <dd className="text-muted">
              <a href="mailto:geng_cs@geng.gg" className="underline">
                geng_cs@geng.gg
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap gap-2">
        <LocaleLink href="/shop" className={buttonClass({ tone: "solid", size: "md" })}>
          스토어 둘러보기
        </LocaleLink>
        <LocaleLink href="/support/notice" className={buttonClass({ tone: "outline", size: "md" })}>
          고객센터
        </LocaleLink>
      </div>
    </StaticPage>
  );
}
