import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { deleteFaq } from "@/features/support/admin/actions";
import { FaqForm } from "@/features/support/admin/components/faq-form";
import { listAdminFaqs, type AdminFaq } from "@/features/support/admin/queries";
import { SUPPORT_CATEGORIES, isSupportCategory } from "@/features/support/types";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "FAQ" };

/** FAQ (IA: ADM-CS-003). 분류별로 순서 숫자가 작은 것부터 스토어 FAQ 에 나온다. */
export default async function AdminFaqsPage(props: PageProps<"/[locale]/admin/support/faqs">) {
  await requireAdmin("support");
  const sp = await props.searchParams;
  const category = typeof sp.category === "string" && isSupportCategory(sp.category) ? sp.category : undefined;
  const faqs = await listAdminFaqs(category);
  const editing =
    typeof sp.edit === "string" ? (faqs.find((faq) => faq.id === sp.edit) ?? (await listAdminFaqs()).find((faq) => faq.id === sp.edit)) : undefined;

  return (
    <>
      <AdminPageHeader section="고객센터" title="FAQ" description="게시한 FAQ 는 스토어 고객센터 > FAQ 에 분류별로 나옵니다." />

      <FaqForm key={editing?.id ?? "new"} faq={editing} />

      <FilterBar>
        <SelectField name="category" defaultValue={category ?? ""} className="w-[200px]">
          <option value="">모든 분류</option>
          {SUPPORT_CATEGORIES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
        <Button type="submit" size="md">
          보기
        </Button>
        <span className="ml-auto text-[13px] text-muted">{faqs.length}건</span>
      </FilterBar>

      <AdminTable<AdminFaq>
        rows={faqs}
        rowKey={(row) => row.id}
        empty="등록된 FAQ 가 없습니다."
        columns={[
          { key: "category", label: "분류", width: "110px", render: (row) => row.category },
          { key: "order", label: "순서", width: "60px", align: "center", render: (row) => row.sortOrder },
          {
            key: "question",
            label: "질문",
            width: "1fr",
            render: (row) => (
              <LocaleLink href={`/admin/support/faqs?edit=${row.id}${category ? `&category=${encodeURIComponent(category)}` : ""}`} className="hover:underline">
                {row.question}
              </LocaleLink>
            ),
          },
          {
            key: "status",
            label: "상태",
            width: "90px",
            render: (row) =>
              row.isPublished ? <StatusBadge tone="active">게시중</StatusBadge> : <StatusBadge tone="disabled">미게시</StatusBadge>,
          },
          { key: "updated", label: "수정일", width: "150px", render: (row) => kstDateTime(row.updatedAt) },
          {
            key: "actions",
            label: "",
            width: "70px",
            align: "end",
            render: (row) => (
              <form action={deleteFaq}>
                <input type="hidden" name="id" value={row.id} />
                <button type="submit" className={buttonClass({ tone: "outline", size: "sm", className: "text-sale" })}>
                  삭제
                </button>
              </form>
            ),
          },
        ]}
      />
    </>
  );
}
