import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { StatusBadge } from "@/components/ui/status-badge";
import { getCurrentMember } from "@/features/account/queries";
import { InquiryForm } from "@/features/support/components/inquiry-form";
import { SupportShell } from "@/features/support/components/support-shell";
import { listInquiryOrders, listMemberInquiries } from "@/features/support/queries";
import { dotDate, INQUIRY_STATUS_LABEL, type MemberInquiry } from "@/features/support/types";
import { loginPath } from "@/i18n/server";

export const metadata: Metadata = {
  title: "1:1 문의 | Gen.G Online Store",
};

/** 1:1 문의 — **Figma 시안 없음**. 회원 전용: 내 문의 내역과 작성 폼. */
export default async function InquiryPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/support/inquiry"));

  const [inquiries, orders] = await Promise.all([listMemberInquiries(member.id), listInquiryOrders(member.id)]);

  return (
    <SupportShell active="/support/inquiry">
      <InquiryForm orders={orders} />

      <section className="flex flex-col gap-5">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[16px] font-bold text-ink">내 문의 내역</h2>
          <span className="text-[14px] text-muted">{inquiries.length}건</span>
        </div>

        {inquiries.length === 0 ? (
          <p className="border-y border-line py-[50px] text-center text-[14px] text-muted">등록한 문의가 없습니다.</p>
        ) : (
          <ul className="flex flex-col border-t border-ink">
            {inquiries.map((inquiry) => (
              <InquiryItem key={inquiry.id} inquiry={inquiry} />
            ))}
          </ul>
        )}
      </section>
    </SupportShell>
  );
}

function InquiryItem({ inquiry }: { inquiry: MemberInquiry }) {
  return (
    <li className="border-b border-line">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-4 text-[14px] text-ink">
          <StatusBadge tone={inquiry.status === "answered" ? "active" : "neutral"}>
            {INQUIRY_STATUS_LABEL[inquiry.status]}
          </StatusBadge>
          <span className="text-[13px] text-muted">[{inquiry.category}]</span>
          <span className="min-w-0 flex-1 truncate font-medium">{inquiry.title}</span>
          <span className="text-[13px] text-muted">{dotDate(inquiry.createdAt)}</span>
        </summary>

        <div className="flex flex-col gap-4 px-5 pb-6">
          {inquiry.orderNo && <p className="text-[13px] text-muted">주문번호 · {inquiry.orderNo}</p>}
          <div className="flex flex-col gap-1 text-[14px]/[1.7] text-ink">
            {inquiry.body.split("\n").map((line, index) => (
              <p key={index}>{line || " "}</p>
            ))}
          </div>

          {inquiry.answerBody ? (
            <div className="flex flex-col gap-3 rounded-field bg-surface-soft p-5">
              <p className="text-[14px] font-bold text-ink">답변</p>
              <div className="flex flex-col gap-1 text-[14px]/[1.7] text-ink">
                {inquiry.answerBody.split("\n").map((line, index) => (
                  <p key={index}>{line || " "}</p>
                ))}
              </div>
              <p className="text-[12px] text-muted">{dotDate(inquiry.answeredAt)}</p>
            </div>
          ) : (
            <p className="text-[13px] text-muted">답변을 준비하고 있습니다. 답변이 등록되면 이곳에서 확인할 수 있습니다.</p>
          )}
        </div>
      </details>
    </li>
  );
}
