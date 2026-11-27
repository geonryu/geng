import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductCard } from "@/components/ui/product-card";
import { SearchField } from "@/components/ui/search-field";
import { normalizeQuery, searchProducts } from "@/features/search/queries";
import { localePath } from "@/i18n/server";

export async function generateMetadata(props: PageProps<"/[locale]/search">): Promise<Metadata> {
  const q = normalizeQuery((await props.searchParams).q);
  return { title: q ? `'${q}' 검색결과 | Gen.G Online Store` : "검색 | Gen.G Online Store" };
}

/**
 * 상품 검색 결과 — **Figma 시안 없음**.
 * 진열 목록(ProductListView)과 같은 폭 · 제목 위계 · 5열 ProductCard 그리드를 쓴다.
 */
export default async function SearchPage(props: PageProps<"/[locale]/search">) {
  const q = normalizeQuery((await props.searchParams).q);
  const [products, action] = await Promise.all([searchProducts(q), localePath("/search")]);

  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb items={[{ label: "홈", href: "/" }, { label: "검색" }]} />

      <section className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline gap-2">
            <h1 className="text-[24px] font-bold text-ink">{q ? `'${q}' 검색결과` : "상품 검색"}</h1>
            {q && <span className="text-[14px] text-muted">{products.length}개</span>}
          </div>
          <SearchField key={q} action={action} defaultValue={q} className="max-w-[480px]" />
        </div>

        {!q ? (
          <p className="border-y border-line py-[50px] text-center text-[16px] font-medium text-ink">
            찾으시는 상품명이나 선수 이름을 입력해 주세요.
          </p>
        ) : products.length === 0 ? (
          <EmptyState message={`'${q}'에 대한 검색결과가 없습니다.`} action={{ label: "전체 상품 보기", href: "/shop" }} />
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
            {products.map((product) => (
              <li key={product.id}>
                <ProductCard
                  imageSrc={product.thumbnailSrc ?? "/assets/icons/empty-state.svg"}
                  imageAlt={product.name}
                  title={product.name}
                  price={product.price}
                  href={`/products/${product.slug}`}
                  titleLines={2}
                  sale={product.originalPrice ? { originalPrice: product.originalPrice } : undefined}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </Container>
  );
}
