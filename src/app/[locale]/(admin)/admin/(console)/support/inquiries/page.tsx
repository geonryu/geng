import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { answerInquiry } from "@/features/support/admin/actions";
import { AnswerForm } from "@/features/support/admin/components/answer-form";
import { listAdminInquiries, type AdminInquiry } from "@/features/support/admin/queries";
import { INQUIRY_STATUS_LABEL, SUPPORT_CATEGORIES, isSupportCategory } from "@/features/support/types";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "1:1 문의" };

/**
 * 1:1 문의 (IA: ADM-CS-001). 기본은 답변대기만, 오래된 순. 줄을 펼쳐 답변을 쓰면
 * 회원의 고객센터 > 1:1 문의 화면에 바로 보인다.
 */
export default async function AdminInquiriesPage(props: PageProps<"/[locale]/admin/support/inquiries">) {
  await requireAdmin("support");
  const sp = await props.searchParams;
  const statusParam = typeof sp.status === "string" ? sp.status : "pending";
  const status = statusParam === "pending" || statusParam === "answered" ? statusParam : undefined;
  const category = typeof sp.category === "string" && isSupportCategory(sp.category) ? sp.category : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const rows = await listAdminInquiries({ status, category, q: q || undefined });

  return (
    <>
      <AdminPageHeader section="고객센터" title="1:1 문의" description="회원이 남긴 문의에 답변합니다. 답변을 저장하면 답변완료로 바뀌고 회원 화면에 바로 보입니다." />

      <FilterBar>
        <SelectField name="status" defaultValue={statusParam} className="w-[160px]">
          <option value="pending">답변대기</option>
          <option value="answered">답변완료</option>
          <option value="all">전체</option>
        </SelectField>
        <SelectField name="category" defaultValue={category ?? ""} className="w-[160px]">
          <option value="">모든 유형</option>
          {SUPPORT_CATEGORIES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
        <BoxField name="q" defaultValue={q} placeholder="제목 · 주문번호" className="w-[240px]" />
        <Button type="submit" size="md">
          검색
        </Button>
        <span className="ml-auto text-[13px] text-muted">{rows.length}건</span>
      </FilterBar>

      {rows.length === 0 ? (
        <p className="rounded-field border border-line px-5 py-12 text-center text-[14px] text-muted">
          {status === "pending" ? "답변을 기다리는 문의가 없습니다." : "조건에 맞는 문의가 없습니다."}
        </p>
      ) : (
        <ul className="flex flex-col rounded-field border border-line">
          {rows.map((row) => (
            <InquiryRow key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

function InquiryRow({ row }: { row: AdminInquiry }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3 text-[14px] text-ink hover:bg-surface-soft">
          <StatusBadge tone={row.status === "pending" ? "attention" : "disabled"}>{INQUIRY_STATUS_LABEL[row.status]}</StatusBadge>
          <span className="w-[80px] shrink-0 text-[13px] text-muted">{row.category}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{row.title}</span>
          <span className="text-[13px] text-muted">{row.memberLabel}</span>
          <span className="w-[150px] shrink-0 text-right text-[13px] text-muted">{kstDateTime(row.createdAt)}</span>
        </summary>

        <div className="grid gap-5 border-t border-line px-4 py-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted">
              {row.orderNo ? `주문번호 ${row.orderNo}` : "주문 무관"} · {row.memberLabel}
            </p>
            <p className="text-[14px]/[1.7] whitespace-pre-line text-ink">{row.body}</p>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted">
              {row.answeredAt ? `답변 ${kstDateTime(row.answeredAt)}` : "답변 작성"}
            </p>
            <AnswerForm action={answerInquiry} id={row.id} defaultValue={row.answerBody ?? ""} answered={row.status === "answered"} />
          </div>
        </div>
      </details>
    </li>
  );
}
