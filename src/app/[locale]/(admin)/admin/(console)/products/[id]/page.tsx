import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { NoticeBox } from "@/components/ui/notice-box";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { ProductForm } from "@/features/products/admin/components/product-form";
import { getAdminProduct, purchasability } from "@/features/products/admin/queries";
import { PUBLIC_STATUSES, STATUS_LABEL, STATUS_TONE } from "@/features/products/admin/templates";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "상품 수정" };

/**
 * 상품 수정 (IA: ADM-PRD-002). 미러 상품(source='mirror')은 외부 채널이 원본이라
 * 같은 화면을 읽기 전용으로 보여준다 (AGENTS.md §1 — 외부몰 원본을 되쓰지 않는다).
 */
export default async function AdminProductEditPage(props: PageProps<"/[locale]/admin/products/[id]">) {
  await requireAdmin("products");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await props.searchParams;

  const product = await getAdminProduct(id);
  if (!product) notFound();

  const mirror = product.source === "mirror";
  const buyable = purchasability(product);
  const visible = PUBLIC_STATUSES.includes(product.status);

  return (
    <>
      <AdminPageHeader
        section="상품 · 예약"
        title={product.name}
        description={`최근 수정 ${kstDateTime(product.updatedAt)}`}
        actions={
          <>
            {visible && (
              <LocaleLink href={`/products/${product.slug}`} target="_blank" rel="noopener" className={buttonClass({ tone: "outline-strong", size: "sm" })}>
                상품 보기 ↗
              </LocaleLink>
            )}
            <LocaleLink href="/admin/products" className={buttonClass({ tone: "outline", size: "sm" })}>
              목록
            </LocaleLink>
          </>
        }
      />

      {sp.created === "1" && <p className="rounded-field border border-ink px-5 py-3 text-[14px] text-ink">상품을 등록했습니다. 이어서 내용을 다듬고 상태를 바꾸세요.</p>}

      <dl className="grid gap-px overflow-hidden rounded-field border border-line bg-line sm:grid-cols-3">
        <div className="flex flex-col gap-2 bg-white px-5 py-4">
          <dt className="text-[13px] text-muted">상태</dt>
          <dd>
            <StatusBadge tone={STATUS_TONE[product.status]}>{STATUS_LABEL[product.status]}</StatusBadge>
          </dd>
        </div>
        <div className="flex flex-col gap-2 bg-white px-5 py-4">
          <dt className="text-[13px] text-muted">스토어 노출</dt>
          <dd className="text-[14px] text-ink">{visible ? `/products/${product.slug} 에 보입니다` : "스토어에 보이지 않습니다 (임시저장 · 숨김)"}</dd>
        </div>
        <div className="flex flex-col gap-2 bg-white px-5 py-4">
          <dt className="text-[13px] text-muted">자사몰 구매</dt>
          <dd className="flex flex-col gap-1 text-[14px]">
            {buyable.ok ? (
              <span className="text-ink">구매 가능</span>
            ) : (
              <>
                <span className="text-sale">구매 불가</span>
                {buyable.reasons.map((reason) => (
                  <span key={reason} className="text-[13px] text-muted">
                    ∙ {reason}
                  </span>
                ))}
              </>
            )}
          </dd>
        </div>
      </dl>

      {mirror && (
        <NoticeBox
          title="외부 채널 원본 상품 — 여기서 수정하지 않습니다"
          items={[
            `원본: ${product.externalChannel ?? "-"} · 상품번호 ${product.externalProductId ?? "-"}`,
            "이 상품은 외부 채널에서 동기화된 읽기 전용 사본입니다. 수정은 원본 채널 관리자에서 하세요.",
          ]}
        />
      )}

      <ProductForm product={product} readOnly={mirror} />
    </>
  );
}
