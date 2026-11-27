import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { Button } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { requireAdmin } from "@/features/admin/auth";
import { addTabProduct, deleteShowcaseTab, moveShowcaseTab, moveTabProduct, removeTabProduct } from "@/features/content/actions";
import { listAdminShowcaseTabs, listShowcaseTabProducts, searchProductsForPicker } from "@/features/content/admin-queries";
import { ProductPicker } from "@/features/content/components/admin/product-picker";
import { MoveButtons } from "@/features/content/components/admin/row-actions";
import { ShowcaseTabForm } from "@/features/content/components/admin/showcase-tab-form";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "진열 탭" };

const SECTIONS = [
  { id: "popular", label: "Most Popular", hint: "메인 배너 아래 가로 슬라이드 진열" },
  { id: "product", label: "Product", hint: "메인 맨 아래 5칸 × 2줄 진열" },
] as const;

/**
 * 진열 탭 (IA: ADM-CONT-003 · REQ003-05). 섹션마다 탭을 만들고, 탭별로 상품을 순서대로 고른다.
 * 스토어에는 진열 · 판매 중 상품이 하나 이상 있는 탭만 보인다.
 */
export default async function AdminShowcasePage(props: PageProps<"/[locale]/admin/content/showcase">) {
  await requireAdmin("content");
  const [{ locale }, sp] = await Promise.all([props.params, props.searchParams]);
  const section = sp.section === "product" ? "product" : "popular";
  const q = typeof sp.q === "string" ? sp.q : "";

  const { rows, error } = await listAdminShowcaseTabs();
  const tabs = rows.filter((row) => row.section === section);
  const selected = tabs.find((tab) => tab.id === sp.tab) ?? tabs[0];
  const [products, results] = await Promise.all([
    selected ? listShowcaseTabProducts(selected.id) : Promise.resolve([]),
    selected && q ? searchProductsForPicker(q) : Promise.resolve([]),
  ]);
  const sectionInfo = SECTIONS.find((item) => item.id === section)!;

  return (
    <>
      <AdminPageHeader
        section="콘텐츠"
        title="진열 탭"
        description="메인의 Most Popular · Product 영역에 보일 탭과 탭별 상품을 정합니다."
      />

      {error && <p className="rounded-field border border-sale px-4 py-3 text-[13px] text-sale">진열 탭을 불러오지 못했습니다: {error}</p>}

      <nav className="flex border-b border-line" aria-label="진열 영역">
        {SECTIONS.map((item) => {
          const count = rows.filter((row) => row.section === item.id).length;
          return (
            <LocaleLink
              key={item.id}
              href={`/admin/content/showcase?section=${item.id}`}
              aria-current={item.id === section ? "page" : undefined}
              className={cn(
                "-mb-px flex h-[45px] items-center gap-1 border-b px-5 text-[16px]",
                item.id === section ? "border-ink font-bold text-ink" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {item.label}
              <span className="text-[13px] font-normal">{count}</span>
            </LocaleLink>
          );
        })}
      </nav>

      <div className="grid gap-8 xl:grid-cols-[360px_minmax(0,1fr)]">
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-bold text-ink">{sectionInfo.label} 탭</h2>
            <p className="text-[13px] text-muted">{sectionInfo.hint}. 위에서부터 왼쪽 → 오른쪽 순서입니다.</p>
          </div>

          {tabs.length === 0 ? (
            <p className="rounded-field border border-line px-4 py-8 text-center text-[13px] text-muted">
              탭이 없습니다. 지금은 기본 시안 진열이 보입니다.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
              {tabs.map((tab, index) => (
                <li key={tab.id} className={cn("flex items-center gap-3 px-4 py-2", tab.id === selected?.id && "bg-surface-soft")}>
                  <LocaleLink
                    href={`/admin/content/showcase?section=${section}&tab=${tab.id}`}
                    className="flex min-w-0 flex-1 items-baseline gap-2 text-[14px] text-ink"
                  >
                    <span className={cn("truncate", tab.id === selected?.id && "font-bold")}>{tab.label}</span>
                    <span className="shrink-0 text-[12px] text-muted">상품 {tab.productCount}</span>
                  </LocaleLink>
                  <MoveButtons action={moveShowcaseTab} hidden={{ id: tab.id }} first={index === 0} last={index === tabs.length - 1} />
                </li>
              ))}
            </ul>
          )}

          <ShowcaseTabForm section={section} />
        </section>

        <section className="flex flex-col gap-4">
          {selected ? (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
                <div className="flex min-w-[280px] flex-1 flex-col gap-2">
                  <h2 className="text-[16px] font-bold text-ink">‘{selected.label}’ 탭 상품</h2>
                  <ShowcaseTabForm key={selected.id} section={section} tab={selected} />
                </div>
                <form action={deleteShowcaseTab}>
                  <input type="hidden" name="id" value={selected.id} />
                  <input type="hidden" name="section" value={section} />
                  <input type="hidden" name="locale" value={locale} />
                  <Button type="submit" size="sm" tone="outline">
                    탭 삭제
                  </Button>
                </form>
              </div>
              <ProductPicker
                products={products}
                results={results}
                query={q}
                owner={{ tabId: selected.id }}
                preserve={{ section, tab: selected.id }}
                onAdd={addTabProduct}
                onRemove={removeTabProduct}
                onMove={moveTabProduct}
              />
            </>
          ) : (
            <p className="rounded-field border border-line px-5 py-12 text-center text-[14px] text-muted">
              왼쪽에서 탭을 추가하면 상품을 고를 수 있습니다.
            </p>
          )}
        </section>
      </div>

      <NoticeBox
        title="진열 규칙"
        items={[
          "스토어에는 진열 · 판매 중 상품만 보이고, 보일 상품이 없는 탭은 숨겨집니다.",
          "영역에 보일 탭이 하나도 없으면 기본 시안 진열이 대신 보입니다.",
          "상품 상태(진열 · 판매 · 판매종료 · 노출종료)를 정해진 시각에 바꾸려면 예약 캘린더(/admin/schedules)를 쓰세요.",
        ]}
      />
    </>
  );
}
