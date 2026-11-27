import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { PageLinks } from "@/components/ui/page-links";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { PRODUCTS_PAGE_SIZE, listAdminProducts, type AdminProductRow } from "@/features/products/admin/queries";
import { CATEGORY_LABEL, PRODUCT_CATEGORIES, PRODUCT_STATUSES, STATUS_LABEL, STATUS_TONE } from "@/features/products/admin/templates";
import { localePath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "상품 관리" };

/**
 * 상품 관리 (IA: ADM-PRD-001). 드래프트 상품은 여기서 등록·수정하고,
 * 외부 채널 미러 상품은 조회만 한다 (AGENTS.md §1 데이터 방향).
 * 필터는 GET 폼이라 URL 로 공유된다.
 */
export default async function AdminProductsPage(props: PageProps<"/[locale]/admin/products">) {
  await requireAdmin("products");
  const sp = await props.searchParams;
  const value = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : "");
  const page = Math.max(1, Number(value("page")) || 1);

  const filters = { q: value("q"), status: value("status"), category: value("category") };
  const [{ rows, total, error }, basePath] = await Promise.all([listAdminProducts({ ...filters, page }), localePath("/admin/products")]);
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  return (
    <>
      <AdminPageHeader
        section="상품 · 예약"
        title="상품 관리"
        description="자사몰 상품을 등록하고 옵션 · SKU · 이미지 · 상세 정보를 관리합니다. 외부 채널 원본 상품은 조회만 합니다."
        actions={
          <LocaleLink href="/admin/products/new" className={buttonClass({ size: "sm" })}>
            상품 등록
          </LocaleLink>
        }
      />

      <FilterBar>
        <SelectField name="status" defaultValue={filters.status} className="max-w-[160px]" aria-label="상태">
          <option value="">전체 상태</option>
          {PRODUCT_STATUSES.map((id) => (
            <option key={id} value={id}>
              {STATUS_LABEL[id]}
            </option>
          ))}
        </SelectField>
        <SelectField name="category" defaultValue={filters.category} className="max-w-[160px]" aria-label="분류">
          <option value="">전체 분류</option>
          {PRODUCT_CATEGORIES.map((id) => (
            <option key={id} value={id}>
              {CATEGORY_LABEL[id]}
            </option>
          ))}
        </SelectField>
        <BoxField name="q" defaultValue={filters.q} placeholder="상품명 · slug" className="min-w-[220px] flex-1" aria-label="검색어" />
        <Button type="submit" size="md">
          조회
        </Button>
      </FilterBar>

      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-muted">
          {error ? <span className="text-sale">조회 실패: {error}</span> : <>총 <b className="text-ink">{formatWon(total)}</b>개 상품</>}
        </p>
        <AdminTable<AdminProductRow>
          rows={rows}
          rowKey={(row) => row.id}
          rowHref={(row) => `${basePath}/${row.id}`}
          empty="조건에 맞는 상품이 없습니다."
          className="[&_[role=table]]:min-w-[1100px]"
          columns={[
            {
              key: "name",
              label: "상품",
              width: "minmax(240px, 2fr)",
              render: (row) => (
                <span className="flex min-w-0 items-center gap-3">
                  {row.thumbnailSrc ? (
                    // 외부 채널 미러 이미지 호스트도 있어 next/image 대신 img 를 쓴다
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.thumbnailSrc} alt="" className="size-10 shrink-0 rounded-field border border-line object-cover" />
                  ) : (
                    <span className="size-10 shrink-0 rounded-field border border-line bg-surface-soft" />
                  )}
                  <span className="truncate">{row.name}</span>
                </span>
              ),
            },
            { key: "slug", label: "slug", width: "1fr", render: (row) => <span className="font-mono text-[13px] text-muted">{row.slug}</span> },
            { key: "category", label: "분류", width: "90px", render: (row) => (row.category ? CATEGORY_LABEL[row.category] : "-") },
            {
              key: "price",
              label: "판매가 / 정가",
              width: "140px",
              align: "end",
              render: (row) => (
                <span className="flex flex-col items-end leading-tight">
                  <span>{formatWon(row.price)}원</span>
                  {row.originalPrice != null && <span className="text-[12px] text-muted line-through">{formatWon(row.originalPrice)}원</span>}
                </span>
              ),
            },
            { key: "status", label: "상태", width: "110px", render: (row) => <StatusBadge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</StatusBadge> },
            {
              key: "source",
              label: "출처",
              width: "80px",
              render: (row) => <StatusBadge tone={row.source === "mirror" ? "disabled" : "neutral"}>{row.source === "mirror" ? "미러" : "드래프트"}</StatusBadge>,
            },
            { key: "options", label: "옵션", width: "60px", align: "end", render: (row) => (row.optionCount ? `${row.optionCount}개` : "-") },
            {
              key: "stock",
              label: "재고",
              width: "80px",
              align: "end",
              render: (row) => (row.totalStock === null ? <span className="text-sale">SKU 없음</span> : `${formatWon(row.totalStock)}개`),
            },
            { key: "updated", label: "수정일시", width: "150px", render: (row) => kstDateTime(row.updatedAt) },
          ]}
        />
        <PageLinks basePath={basePath} params={params} page={page} pageCount={Math.ceil(total / PRODUCTS_PAGE_SIZE)} />
      </div>
    </>
  );
}
