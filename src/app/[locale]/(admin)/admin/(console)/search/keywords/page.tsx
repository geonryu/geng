import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import {
  addKeywordProduct,
  deleteKeyword,
  moveKeywordProduct,
  removeKeywordProduct,
  toggleKeyword,
} from "@/features/search/actions";
import { listAdminKeywords, searchProductsForMapping, type AdminKeyword } from "@/features/search/admin-queries";
import { KeywordForm } from "@/features/search/components/keyword-form";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "검색 키워드" };

const STATUS_LABEL: Record<string, string> = {
  draft: "작성중",
  hidden: "미진열",
  display: "진열",
  on_sale: "판매중",
  sale_ended: "판매종료",
};

/**
 * 검색 키워드 (IA: ADM-SRCH-001 · REQ003-01 기본형). 상품명에 없는 말(선수명 · 애칭 · 오타)로
 * 검색해도 원하는 상품이 앞에 나오도록 키워드 · 동의어 · 상품을 묶는다.
 */
export default async function AdminSearchKeywordsPage(props: PageProps<"/[locale]/admin/search/keywords">) {
  await requireAdmin("products");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const pq = typeof sp.pq === "string" ? sp.pq.trim() : "";
  const editId = typeof sp.edit === "string" ? sp.edit : undefined;

  const [keywords, all] = await Promise.all([listAdminKeywords(q || undefined), editId && q ? listAdminKeywords() : null]);
  const editing = editId ? (all ?? keywords).find((keyword) => keyword.id === editId) : undefined;
  const candidates = editing && pq ? await searchProductsForMapping(pq) : [];
  const mappedIds = new Set(editing?.products.map((product) => product.id));

  return (
    <>
      <AdminPageHeader
        section="상품"
        title="검색 키워드"
        description="검색어가 키워드나 동의어와 같으면 매핑한 상품을 검색결과 맨 앞에 보여줍니다. 그 뒤에는 상품명이 일치하는 상품이 이어집니다."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_520px]">
        <section className="flex flex-col gap-4">
          <FilterBar>
            <BoxField name="q" defaultValue={q} placeholder="키워드 검색" className="w-[240px]" />
            <Button type="submit" size="md">
              검색
            </Button>
            <span className="ml-auto text-[13px] text-muted">{keywords.length}개</span>
          </FilterBar>

          <AdminTable<AdminKeyword>
            rows={keywords}
            rowKey={(row) => row.id}
            empty="등록된 키워드가 없습니다."
            columns={[
              {
                key: "keyword",
                label: "키워드",
                width: "1fr",
                render: (row) => (
                  <LocaleLink
                    href={`/admin/search/keywords?edit=${row.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                    className={row.id === editing?.id ? "font-bold underline" : "hover:underline"}
                  >
                    {row.keyword}
                  </LocaleLink>
                ),
              },
              {
                key: "synonyms",
                label: "동의어",
                width: "1.4fr",
                render: (row) => (row.synonyms.length ? row.synonyms.join(", ") : <span className="text-muted">-</span>),
              },
              { key: "count", label: "상품", width: "60px", align: "center", render: (row) => row.products.length },
              {
                key: "status",
                label: "상태",
                width: "80px",
                render: (row) =>
                  row.isActive ? <StatusBadge tone="active">사용</StatusBadge> : <StatusBadge tone="disabled">중지</StatusBadge>,
              },
              { key: "updated", label: "수정일", width: "150px", render: (row) => kstDateTime(row.updatedAt) },
              {
                key: "actions",
                label: "",
                width: "130px",
                align: "end",
                render: (row) => (
                  <span className="flex items-center gap-2">
                    <form action={toggleKeyword}>
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="value" value={String(!row.isActive)} />
                      <button type="submit" className={buttonClass({ tone: "outline", size: "sm" })}>
                        {row.isActive ? "중지" : "사용"}
                      </button>
                    </form>
                    <form action={deleteKeyword}>
                      <input type="hidden" name="id" value={row.id} />
                      <button type="submit" className={buttonClass({ tone: "outline", size: "sm", className: "text-sale" })}>
                        삭제
                      </button>
                    </form>
                  </span>
                ),
              },
            ]}
          />
        </section>

        <aside className="flex flex-col gap-4">
          <KeywordForm key={editing?.id ?? "new"} keyword={editing} />

          {editing && (
            <section className="flex flex-col gap-4 rounded-field border border-line p-5">
              <h2 className="text-[16px] font-bold text-ink">매핑된 상품 · {editing.products.length}개</h2>

              {editing.products.length === 0 ? (
                <p className="text-[13px] text-muted">아직 매핑된 상품이 없습니다. 아래에서 상품을 찾아 추가하세요.</p>
              ) : (
                <ol className="flex flex-col divide-y divide-line rounded-field border border-line">
                  {editing.products.map((product, index) => (
                    <li key={product.id} className="flex items-center gap-2 px-3 py-2 text-[14px] text-ink">
                      <span className="w-6 text-[12px] text-muted">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{product.name}</span>
                      <StatusBadge tone={product.status === "on_sale" || product.status === "display" ? "neutral" : "disabled"}>
                        {STATUS_LABEL[product.status] ?? product.status}
                      </StatusBadge>
                      <MoveButton keywordId={editing.id} productId={product.id} direction="up" disabled={index === 0} />
                      <MoveButton
                        keywordId={editing.id}
                        productId={product.id}
                        direction="down"
                        disabled={index === editing.products.length - 1}
                      />
                      <form action={removeKeywordProduct}>
                        <input type="hidden" name="keywordId" value={editing.id} />
                        <input type="hidden" name="productId" value={product.id} />
                        <button type="submit" className={buttonClass({ tone: "outline", size: "sm" })}>
                          빼기
                        </button>
                      </form>
                    </li>
                  ))}
                </ol>
              )}

              <form method="get" className="flex gap-2" role="search">
                <input type="hidden" name="edit" value={editing.id} />
                {q && <input type="hidden" name="q" value={q} />}
                <BoxField name="pq" defaultValue={pq} placeholder="상품명으로 찾기" />
                <Button type="submit" size="md" tone="outline-strong">
                  찾기
                </Button>
              </form>

              {pq && (
                <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
                  {candidates.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-muted">일치하는 상품이 없습니다.</li>}
                  {candidates.map((product) => (
                    <li key={product.id} className="flex items-center gap-2 px-3 py-2 text-[14px] text-ink">
                      <span className="min-w-0 flex-1 truncate">{product.name}</span>
                      <span className="text-[12px] text-muted">{STATUS_LABEL[product.status] ?? product.status}</span>
                      {mappedIds.has(product.id) ? (
                        <span className="text-[12px] text-muted">추가됨</span>
                      ) : (
                        <form action={addKeywordProduct}>
                          <input type="hidden" name="keywordId" value={editing.id} />
                          <input type="hidden" name="productId" value={product.id} />
                          <button type="submit" className={buttonClass({ tone: "solid", size: "sm" })}>
                            추가
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function MoveButton({
  keywordId,
  productId,
  direction,
  disabled,
}: {
  keywordId: string;
  productId: string;
  direction: "up" | "down";
  disabled: boolean;
}) {
  return (
    <form action={moveKeywordProduct}>
      <input type="hidden" name="keywordId" value={keywordId} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="direction" value={direction} />
      <button
        type="submit"
        disabled={disabled}
        aria-label={direction === "up" ? "위로" : "아래로"}
        className={buttonClass({ tone: "outline", size: "sm" })}
      >
        {direction === "up" ? "↑" : "↓"}
      </button>
    </form>
  );
}
