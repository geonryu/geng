import type { Metadata } from "next";

import { PolicyView } from "@/features/legal/components/policy-view";
import { PRIVACY } from "@/features/legal/policies";

export const metadata: Metadata = {
  title: "개인정보처리방침 | Gen.G Online Store",
};

/** 개인정보처리방침 — 푸터 정책 링크 대상. PG 심사 필수 페이지. */
export default function Page() {
  return <PolicyView doc={PRIVACY} />;
}
