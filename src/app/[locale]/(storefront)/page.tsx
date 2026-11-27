import { MainBanner } from "@/features/content/components/main-banner";
import { ReleaseStrip } from "@/features/content/components/release-strip";
import { SubBannerSection } from "@/features/content/components/sub-banner-section";
import {
  getMainBannerSlides,
  getReleaseItems,
  getShowcaseTabs,
  getSubBannerItems,
} from "@/features/content/queries";
import { ProductShowcase } from "@/features/products/components/product-showcase";

/**
 * 메인 화면 — Figma 젠지온라인리뉴얼 / 최종화면 / 메인_PC (node 277:5039), 메인_MO (node 290:13054)
 * 시안의 세로 리듬: 헤더 아래 16px → 배너 → 36px → Release → 섹션 간 56px → 푸터.
 *
 * 콘텐츠는 어드민(/admin/content/*)에서 관리하는 DB 값이다. 섹션별로 비어 있으면
 * main-page-data.ts 목업으로 떨어진다 (features/content/queries.ts).
 */
export default async function StorefrontHomePage() {
  const [slides, releases, popularTabs, subBanners, productTabs] = await Promise.all([
    getMainBannerSlides(),
    getReleaseItems(),
    getShowcaseTabs("popular"),
    getSubBannerItems(),
    getShowcaseTabs("product"),
  ]);

  return (
    <div className="flex flex-col gap-10 py-4 lg:gap-14 lg:py-4">
      <div className="flex flex-col gap-9">
        <MainBanner slides={slides} />
        <ReleaseStrip items={releases} />
      </div>

      <ProductShowcase title="Most Popular" tabs={popularTabs} variant="carousel" />

      <SubBannerSection items={subBanners} />

      <ProductShowcase title="Product" tabs={productTabs} variant="list" />
    </div>
  );
}
