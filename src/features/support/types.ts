/** 고객센터 공통 값 — 0013_support.sql (notices · faqs · inquiries) */

/** FAQ · 1:1 문의 공통 분류. DB 는 text 라 이 목록이 기준이다. */
export const SUPPORT_CATEGORIES = ["주문/결제", "배송", "교환/반품", "회원", "상품", "기타"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export function isSupportCategory(value: string): value is SupportCategory {
  return (SUPPORT_CATEGORIES as readonly string[]).includes(value);
}

export type InquiryStatus = "pending" | "answered";

export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  pending: "답변대기",
  answered: "답변완료",
};

export type NoticeSummary = {
  id: string;
  title: string;
  isPinned: boolean;
  publishedAt: string | null;
  createdAt: string;
};

export type Notice = NoticeSummary & { body: string };

export type Faq = {
  id: string;
  category: string;
  question: string;
  answer: string;
};

export type MemberInquiry = {
  id: string;
  orderNo: string | null;
  category: string;
  title: string;
  body: string;
  status: InquiryStatus;
  answerBody: string | null;
  answeredAt: string | null;
  createdAt: string;
};

/** "2026-08-29T..." → "2026.08.29" (KST) */
export function dotDate(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(value)).replace(/-/g, ".");
}
