import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { NoticeBox } from "@/components/ui/notice-box";
import { POLICY_DRAFT } from "@/features/legal/policies";
import type { PolicyDocument, PolicyTable } from "@/features/legal/types";

/**
 * 정책 문서 공통 뷰 — **Figma 시안 없음**.
 * 목록 화면(ProductListView)과 같은 폭·브레드크럼·제목 위계를 따르고, 본문은 읽기용 14px.
 */
export function PolicyView({ doc }: { doc: PolicyDocument }) {
  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb items={[{ label: "홈", href: "/" }, { label: doc.title }]} />

      <article className="flex max-w-[860px] flex-col gap-10 text-[14px]/[1.7] text-ink">
        <header className="flex flex-col gap-2">
          <h1 className="text-[24px] font-bold">{doc.title}</h1>
          <p className="text-muted">
            시행일 {doc.effectiveDate ?? "(확정 전)"}
          </p>
        </header>

        {POLICY_DRAFT && (
          <NoticeBox
            title="검토 중인 초안입니다"
            items={["법무 검토 전 문안이며, 괄호로 표시된 값은 확정 전입니다."]}
          />
        )}

        {doc.intro && <p>{doc.intro}</p>}

        {doc.sections.map((section) => (
          <section key={section.heading} className="flex flex-col gap-3">
            <h2 className="text-[16px] font-bold">{section.heading}</h2>
            {section.paragraphs?.map((text) => <p key={text}>{text}</p>)}
            {section.bullets && (
              <ul className="flex flex-col gap-1">
                {section.bullets.map((item) => (
                  <li key={item} className="flex gap-1">
                    <span aria-hidden="true">∙</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
            {section.table && <PolicyTableView table={section.table} />}
            {section.after?.map((text) => (
              <p key={text} className="text-muted">
                {text}
              </p>
            ))}
          </section>
        ))}
      </article>
    </Container>
  );
}

function PolicyTableView({ table }: { table: PolicyTable }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse border-t border-ink text-left text-[13px]">
        <thead>
          <tr className="border-b border-line bg-surface-soft">
            {table.head.map((cell) => (
              <th key={cell} scope="col" className="px-3 py-2 font-bold">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.join("|")} className="border-b border-line align-top">
              {row.map((cell, index) => (
                <td key={`${index}-${cell}`} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
