import type { Metadata } from "next";

import { buttonClass } from "@/components/ui/button";
import { NoticeBox } from "@/components/ui/notice-box";
import { StaticPage } from "@/features/legal/components/static-page";

export const metadata: Metadata = {
  title: "광고·제휴 문의 | Gen.G Online Store",
};

const CONTACT_EMAIL = "geng_cs@geng.gg";
const MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("[광고·제휴 문의] ")}`;

/** 광고·제휴 문의 — 푸터 링크 대상. 별도 접수 폼 없이 메일로 받는다. */
export default function PartnershipPage() {
  return (
    <StaticPage title="광고·제휴 문의" lead="Gen.G Online Store와 함께할 파트너를 기다립니다.">
      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold">문의 방법</h2>
        <p>
          상품 협업, 광고, 입점 등 제휴 제안은 아래 메일로 보내 주세요. 담당자가 내용을 검토한 뒤 회신드립니다.
        </p>
        <p className="text-[16px] font-bold">
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
            {CONTACT_EMAIL}
          </a>
        </p>
      </section>

      <NoticeBox
        title="메일에 함께 적어주세요"
        items={["회사(단체)명과 담당자 연락처", "제안 유형 (상품 협업 · 광고 · 입점 · 기타)", "제안 내용과 희망 일정", "참고 자료가 있다면 첨부"]}
      />

      <div>
        <a href={MAILTO} className={buttonClass({ tone: "solid", size: "lg", className: "w-full max-w-[300px]" })}>
          메일로 문의하기
        </a>
      </div>
    </StaticPage>
  );
}
