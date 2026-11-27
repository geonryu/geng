import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { answerProductQuestion } from "@/features/support/admin/actions";
import { AnswerForm } from "@/features/support/admin/components/answer-form";
import { listAdminProductQuestions, type AdminProductQuestion } from "@/features/support/admin/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "상품 Q&A" };

/**
 * 상품 Q&A (IA: ADM-PROD-004). 답변대기를 오래된 순으로 먼저 보여준다.
 * 답변은 줄 단위로 저장돼 상품상세 Q&A 에 그대로 나온다. 비밀글은 작성자에게만 보인다.
 */
export default async function AdminProductQuestionsPage(props: PageProps<"/[locale]/admin/products/questions">) {
  await requireAdmin("products");
  const sp = await props.searchParams;
  const statusParam = typeof sp.status === "string" ? sp.status : "all";
  const status = statusParam === "pending" || statusParam === "answered" ? statusParam : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const rows = await listAdminProductQuestions({ status, q: q || undefined });
  const pending = rows.filter((row) => row.status === "pending").length;

  return (
    <>
      <AdminPageHeader section="상품" title="상품 Q&A" description="상품상세 Q&A 에 남긴 문의에 답변합니다. 답변을 저장하면 답변완료로 바뀝니다." />

      <FilterBar>
        <SelectField name="status" defaultValue={statusParam} className="w-[160px]">
          <option value="all">전체 (대기 먼저)</option>
          <option value="pending">답변대기</option>
          <option value="answered">답변완료</option>
        </SelectField>
        <BoxField name="q" defaultValue={q} placeholder="문의 제목" className="w-[240px]" />
        <Button type="submit" size="md">
          검색
        </Button>
        <span className="ml-auto text-[13px] text-muted">
          {rows.length}건 · 답변대기 {pending}건
        </span>
      </FilterBar>

      {rows.length === 0 ? (
        <p className="rounded-field border border-line px-5 py-12 text-center text-[14px] text-muted">조건에 맞는 문의가 없습니다.</p>
      ) : (
        <ul className="flex flex-col rounded-field border border-line">
          {rows.map((row) => (
            <QuestionRow key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

function QuestionRow({ row }: { row: AdminProductQuestion }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <details>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3 text-[14px] text-ink hover:bg-surface-soft">
          <StatusBadge tone={row.status === "pending" ? "attention" : "disabled"}>
            {row.status === "pending" ? "답변대기" : "답변완료"}
          </StatusBadge>
          {row.secret && <StatusBadge>비밀글</StatusBadge>}
          <span className="w-[200px] shrink-0 truncate text-[13px] text-muted">{row.productName}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{row.title}</span>
          <span className="text-[13px] text-muted">{row.author}</span>
          <span className="w-[150px] shrink-0 text-right text-[13px] text-muted">{kstDateTime(row.createdAt)}</span>
        </summary>

        <div className="grid gap-5 border-t border-line px-4 py-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted">
              {row.productSlug ? (
                <LocaleLink href={`/products/${row.productSlug}`} target="_blank" className="underline-offset-2 hover:underline">
                  {row.productName} ↗
                </LocaleLink>
              ) : (
                row.productName
              )}
            </p>
            <p className="text-[14px]/[1.7] whitespace-pre-line text-ink">{row.body || "(본문 없음)"}</p>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-muted">{row.answeredAt ? `답변 ${kstDateTime(row.answeredAt)}` : "답변 작성"}</p>
            <AnswerForm
              action={answerProductQuestion}
              id={row.id}
              defaultValue={(row.answerBody ?? []).join("\n")}
              answered={row.status === "answered"}
            />
          </div>
        </div>
      </details>
    </li>
  );
}
