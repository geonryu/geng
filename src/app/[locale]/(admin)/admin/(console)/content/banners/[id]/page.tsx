import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { Button, buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { addBannerProduct, deleteBanner, moveBannerProduct, removeBannerProduct } from "@/features/content/actions";
import { getAdminBanner, searchProductsForPicker } from "@/features/content/admin-queries";
import { BannerForm } from "@/features/content/components/admin/banner-form";
import { ProductPicker } from "@/features/content/components/admin/product-picker";
import { exposureStatus } from "@/features/content/period";

export const metadata: Metadata = { title: "배너 수정" };

/** 배너 수정 (ADM-CONT-001). 서브 배너는 아래에서 카드에 붙일 상품을 고른다. */
export default async function AdminBannerEditPage(props: PageProps<"/[locale]/admin/content/banners/[id]">) {
  await requireAdmin("content");
  const [{ locale, id }, sp] = await Promise.all([props.params, props.searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const q = typeof sp.q === "string" ? sp.q : "";
  const [found, results] = await Promise.all([getAdminBanner(id), q ? searchProductsForPicker(q) : Promise.resolve([])]);
  if (!found) notFound();

  const { banner, products } = found;
  const status = exposureStatus(banner);
  const name = banner.title_lines.join(" ") || "(제목 없음)";

  return (
    <>
      <AdminPageHeader
        section="콘텐츠 · 배너"
        title={`${banner.slot === "main" ? "메인" : "서브"} 배너 수정`}
        description={name}
        actions={
          <>
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <LocaleLink href="/admin/content/banners" className={buttonClass({ tone: "outline", size: "sm" })}>
              목록
            </LocaleLink>
          </>
        }
      />

      {sp.created === "1" && (
        <p className="rounded-field border border-line bg-surface-soft px-4 py-3 text-[13px] text-ink">
          배너를 만들었습니다.{banner.slot === "sub" && " 아래에서 카드에 붙일 상품을 고르세요."}
        </p>
      )}

      <BannerForm banner={banner} />

      {banner.slot === "sub" && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-[16px] font-bold text-ink">카드 아래 상품</h2>
            <p className="text-[13px] text-muted">서브 배너 카드 하단에 순서대로 보입니다. 시안은 2개 기준입니다.</p>
          </div>
          <ProductPicker
            products={products}
            results={results}
            query={q}
            owner={{ bannerId: banner.id }}
            onAdd={addBannerProduct}
            onRemove={removeBannerProduct}
            onMove={moveBannerProduct}
          />
        </section>
      )}

      <form action={deleteBanner} className="flex items-center justify-between gap-4 rounded-field border border-line px-5 py-4">
        <input type="hidden" name="id" value={banner.id} />
        <input type="hidden" name="locale" value={locale} />
        <p className="text-[13px] text-muted">
          배너를 지우면 연결된 상품 목록과 이 배너에 걸린 예약도 함께 정리됩니다. 잠시 내리려면 ‘스토어에 노출’을 끄세요.
        </p>
        <Button type="submit" size="sm" tone="outline">
          배너 삭제
        </Button>
      </form>
    </>
  );
}
