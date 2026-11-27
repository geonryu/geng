"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { LocaleLink } from "@/components/ui/locale-link";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { saveProduct } from "@/features/products/admin/actions";
import { DetailImageField, GalleryField, type ImageRow } from "@/features/products/admin/components/product-images-field";
import {
  CATEGORY_LABEL,
  DEFAULT_SHIPPING_NOTICE,
  PRODUCT_CATEGORIES,
  PRODUCT_STATUSES,
  STATUS_LABEL,
  applyTemplate,
  isProductCategory,
  isProductStatus,
  makeSku,
  slugify,
  type ProductCategory,
  type ProductStatus,
} from "@/features/products/admin/templates";
import type { AdminProductDetail, ProductFormState, ProductPayload } from "@/features/products/admin/types";
import { localeHref } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";
import { cn } from "@/lib/utils/cn";

/**
 * 상품 등록·수정 폼 (ADM-PRD-002). 반복 행(옵션·이미지·스펙·안내)이 많아 상태는 React 에 두고,
 * 저장 때 hidden input 하나에 JSON 으로 실어 보낸다. 검증의 기준은 서버 액션(zod)이다.
 *
 * 바깥(ProductForm)이 액션 상태를 갖고, 안쪽 폼은 상품 updated_at 으로 key 를 건다 —
 * 저장 후 revalidate 로 새 값이 내려오면 안쪽만 새로 그려져 새 옵션 id · SKU 가 반영되고,
 * 저장 결과 문구는 바깥에 남는다.
 */
export function ProductForm({
  product,
  newId,
  readOnly = false,
}: {
  product?: AdminProductDetail;
  /** 신규 등록 때 서버가 미리 정한 id (이미지 업로드 경로 · 재시도 멱등) */
  newId?: string;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const locale = useLocale();
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, {});

  useEffect(() => {
    if (state.savedId && state.created) {
      router.replace(localeHref(locale, `/admin/products/${state.savedId}?created=1`));
    }
  }, [state, router, locale]);

  return (
    <ProductFormBody
      key={product?.updatedAt ?? "new"}
      productId={product?.id ?? newId ?? ""}
      product={product}
      readOnly={readOnly}
      action={action}
      pending={pending}
      state={state}
    />
  );
}

type OptionRow = {
  key: string;
  id: string | null;
  label: string;
  price: string;
  /** 사용자가 직접 고친 SKU. null 이면 slug·옵션명으로 자동 생성 */
  sku: string | null;
  initialQuantity: string;
  existing: { sku: string; quantity: number } | null;
};
type SpecRow = { key: string; label: string; value: string };
type GuideRow = { key: string; label: string; content: string };

const key = () => crypto.randomUUID();
const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const toInt = (value: string) => (value.trim() === "" ? NaN : Number(value.replaceAll(",", "")));

function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "w-full rounded-field border border-line bg-white px-5 py-3 text-[14px] leading-[1.6] text-ink",
        "placeholder:text-muted focus:border-ink focus:outline-none disabled:bg-surface-soft",
        className,
      )}
      {...props}
    />
  );
}

function Section({ title, description, actions, children }: { title: string; description?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-field border border-line bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[16px] font-bold text-ink">{title}</h2>
          {description && <p className="text-[13px] text-muted">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function ProductFormBody({
  productId,
  product,
  readOnly,
  action,
  pending,
  state,
}: {
  productId: string;
  product?: AdminProductDetail;
  readOnly: boolean;
  action: (formData: FormData) => void;
  pending: boolean;
  state: ProductFormState;
}) {
  const skuByOption = new Map((product?.skus ?? []).map((s) => [s.optionId, s]));
  const baseExisting = skuByOption.get(null) ?? null;

  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(product));
  const [category, setCategory] = useState<ProductCategory | "">(product?.category ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [originalPrice, setOriginalPrice] = useState(product?.originalPrice != null ? String(product.originalPrice) : "");
  const [status, setStatus] = useState<ProductStatus>(product?.status ?? "draft");
  const [shippingNotice, setShippingNotice] = useState(product ? (product.shippingNotice ?? "") : DEFAULT_SHIPPING_NOTICE);
  const [detailHeading, setDetailHeading] = useState((product?.detailHeading ?? []).join("\n"));
  const [highlights, setHighlights] = useState((product?.highlights ?? []).join("\n"));
  const [detailImage, setDetailImage] = useState<string | null>(product?.detailImageSrc ?? null);
  const [detailUploading, setDetailUploading] = useState(false);

  const [options, setOptions] = useState<OptionRow[]>(
    (product?.options ?? []).map((o) => {
      const existing = skuByOption.get(o.id);
      return {
        key: o.id,
        id: o.id,
        label: o.label,
        price: String(o.price),
        sku: existing?.sku ?? null,
        initialQuantity: "0",
        existing: existing ? { sku: existing.sku, quantity: existing.quantity } : null,
      };
    }),
  );
  const [baseSku, setBaseSku] = useState<string | null>(baseExisting?.sku ?? null);
  const [baseQuantity, setBaseQuantity] = useState("0");
  const [images, setImages] = useState<ImageRow[]>((product?.images ?? []).map((i) => ({ key: key(), src: i.src, alt: i.alt })));
  const [specs, setSpecs] = useState<SpecRow[]>((product?.specs ?? []).map((s) => ({ key: key(), ...s })));
  const [guides, setGuides] = useState<GuideRow[]>((product?.guides ?? []).map((g) => ({ key: key(), ...g })));

  const uploading = detailUploading || images.some((i) => i.uploading);
  const optionSku = (row: OptionRow) => row.existing?.sku ?? row.sku ?? makeSku(slug, row.label);
  const baseSkuValue = baseExisting?.sku ?? baseSku ?? makeSku(slug);

  const payload: ProductPayload = {
    id: productId,
    name: name.trim(),
    slug: slug.trim(),
    category: category || null,
    price: toInt(price),
    originalPrice: originalPrice.trim() ? toInt(originalPrice) : null,
    status,
    shippingNotice: shippingNotice.trim(),
    detailHeading: lines(detailHeading),
    highlights: lines(highlights),
    detailImageSrc: detailImage,
    options: options.map((o) => ({
      id: o.id,
      label: o.label.trim(),
      price: toInt(o.price),
      sku: optionSku(o).trim(),
      initialQuantity: o.existing ? 0 : toInt(o.initialQuantity),
    })),
    baseSku: { sku: baseSkuValue.trim(), initialQuantity: baseExisting ? 0 : toInt(baseQuantity) },
    images: images.filter((i) => !i.uploading).map((i) => ({ src: i.src, alt: i.alt.trim() })),
    // 완전히 빈 행은 버린다 — 반쯤 채운 행은 서버가 알려준다
    specs: specs.filter((s) => s.label.trim() || s.value.trim()).map((s) => ({ label: s.label.trim(), value: s.value.trim() })),
    guides: guides.filter((g) => g.label.trim() || g.content.trim()).map((g) => ({ label: g.label.trim(), content: g.content.trim() })),
  };

  const updateOption = (rowKey: string, patch: Partial<OptionRow>) =>
    setOptions((current) => current.map((row) => (row.key === rowKey ? { ...row, ...patch } : row)));
  const moveRow = <T,>(rows: T[], index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return rows;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  };

  function fillTemplate() {
    if (!category) return;
    const next = applyTemplate(category, specs, guides, {
      spec: (label) => ({ key: key(), label, value: "" }),
      guide: (label, content) => ({ key: key(), label, content }),
    });
    setSpecs(next.specs);
    setGuides(next.guides);
  }

  const smallField = "h-[38px] px-3 py-1 text-[13px]";

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
        <Section title="기본 정보">
          <div className="grid gap-5 md:grid-cols-2">
            <FormField label="상품명" required>
              <BoxField
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (!slugTouched) setSlug(slugify(event.target.value));
                }}
                maxLength={200}
                required
              />
            </FormField>
            <FormField label="slug (상품 주소)" required>
              <BoxField
                value={slug}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                }}
                placeholder="예: 2026-pro-jersey"
                maxLength={80}
                required
              />
              <p className="text-[12px] text-muted">
                영문 소문자 · 숫자 · 하이픈. 스토어 주소 /products/{slug || "…"} 가 됩니다. 한글 상품명이면 직접 입력하세요.
              </p>
            </FormField>
            <FormField label="분류">
              <SelectField value={category} onChange={(event) => setCategory(isProductCategory(event.target.value) ? event.target.value : "")}>
                <option value="">미분류</option>
                {PRODUCT_CATEGORIES.map((id) => (
                  <option key={id} value={id}>
                    {CATEGORY_LABEL[id]}
                  </option>
                ))}
              </SelectField>
            </FormField>
            <FormField label="상태" required>
              <SelectField value={status} onChange={(event) => isProductStatus(event.target.value) && setStatus(event.target.value)}>
                {PRODUCT_STATUSES.map((id) => (
                  <option key={id} value={id}>
                    {STATUS_LABEL[id]}
                  </option>
                ))}
              </SelectField>
              <p className="text-[12px] text-muted">정해진 시각에 바꾸려면 예약 캘린더를 쓰세요.</p>
            </FormField>
            <FormField label="판매가 (원)" required>
              <BoxField value={price} onChange={(event) => setPrice(event.target.value)} inputMode="numeric" placeholder="0" required />
            </FormField>
            <FormField label="정가 (원, 할인 시에만)">
              <BoxField value={originalPrice} onChange={(event) => setOriginalPrice(event.target.value)} inputMode="numeric" placeholder="비우면 할인 없음" />
            </FormField>
            <FormField label="배송 안내" className="md:col-span-2">
              <BoxField value={shippingNotice} onChange={(event) => setShippingNotice(event.target.value)} maxLength={200} />
            </FormField>
          </div>
        </Section>

        <Section title="옵션 · SKU" description="옵션마다 SKU 가 하나씩 만들어집니다. 옵션이 없으면 상품에 SKU 하나를 둡니다.">
          {options.length > 0 ? (
            <div className="overflow-x-auto rounded-field border border-line">
              <div className="grid min-w-[760px] grid-cols-[40px_1fr_120px_1.3fr_120px_120px] items-center gap-3 border-b border-line bg-surface-soft px-3 py-2 text-[13px] text-muted">
                <span>순서</span>
                <span>옵션명</span>
                <span>가격 (원)</span>
                <span>SKU</span>
                <span>재고</span>
                <span />
              </div>
              {options.map((row, index) => (
                <div
                  key={row.key}
                  className="grid min-w-[760px] grid-cols-[40px_1fr_120px_1.3fr_120px_120px] items-center gap-3 border-b border-line px-3 py-2 last:border-b-0"
                >
                  <span className="text-[13px] text-muted">{index + 1}</span>
                  <BoxField
                    value={row.label}
                    onChange={(event) => updateOption(row.key, { label: event.target.value })}
                    placeholder="예: M"
                    maxLength={60}
                    className={smallField}
                    aria-label={`${index + 1}번째 옵션명`}
                  />
                  <BoxField
                    value={row.price}
                    onChange={(event) => updateOption(row.key, { price: event.target.value })}
                    inputMode="numeric"
                    className={smallField}
                    aria-label={`${index + 1}번째 옵션 가격`}
                  />
                  {row.existing ? (
                    <span className="truncate font-mono text-[13px] text-ink">{row.existing.sku}</span>
                  ) : (
                    <BoxField
                      value={optionSku(row)}
                      onChange={(event) => updateOption(row.key, { sku: event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })}
                      maxLength={64}
                      className={cn(smallField, "font-mono")}
                      aria-label={`${index + 1}번째 옵션 SKU`}
                    />
                  )}
                  {row.existing ? (
                    <span className="text-[13px] text-ink">{row.existing.quantity}개</span>
                  ) : (
                    <BoxField
                      value={row.initialQuantity}
                      onChange={(event) => updateOption(row.key, { initialQuantity: event.target.value })}
                      inputMode="numeric"
                      className={smallField}
                      aria-label={`${index + 1}번째 옵션 초기 재고`}
                      title="새 SKU 의 초기 수량"
                    />
                  )}
                  <span className="flex gap-1">
                    <Button tone="outline" size="sm" onClick={() => setOptions((c) => moveRow(c, index, -1))} disabled={index === 0} aria-label="위로">
                      ↑
                    </Button>
                    <Button tone="outline" size="sm" onClick={() => setOptions((c) => moveRow(c, index, 1))} disabled={index === options.length - 1} aria-label="아래로">
                      ↓
                    </Button>
                    <Button
                      tone="outline"
                      size="sm"
                      onClick={() => setOptions((c) => c.filter((r) => r.key !== row.key))}
                      disabled={Boolean(row.existing && row.existing.quantity > 0)}
                      title={row.existing && row.existing.quantity > 0 ? "재고가 남은 옵션은 지울 수 없습니다" : undefined}
                    >
                      삭제
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              <FormField label="SKU" required>
                {baseExisting ? (
                  <p className="flex h-[45px] items-center rounded-field border border-line bg-surface-soft px-5 font-mono text-[14px] text-ink">{baseExisting.sku}</p>
                ) : (
                  <BoxField
                    value={baseSkuValue}
                    onChange={(event) => setBaseSku(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                    maxLength={64}
                    className="font-mono"
                  />
                )}
              </FormField>
              <FormField label={baseExisting ? "현재 재고" : "초기 재고"}>
                {baseExisting ? (
                  <p className="flex h-[45px] items-center rounded-field border border-line bg-surface-soft px-5 text-[14px] text-ink">{baseExisting.quantity}개</p>
                ) : (
                  <BoxField value={baseQuantity} onChange={(event) => setBaseQuantity(event.target.value)} inputMode="numeric" />
                )}
              </FormField>
            </div>
          )}

          {options.length > 0 && baseExisting && (
            <p className="text-[13px] text-sale">
              옵션을 추가하면 옵션 없는 SKU {baseExisting.sku} 는 정리됩니다{baseExisting.quantity > 0 ? ` — 재고 ${baseExisting.quantity}개가 남아 있어 먼저 0으로 맞춰야 합니다` : ""}.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              tone="outline-strong"
              size="sm"
              onClick={() =>
                setOptions((current) => [
                  ...current,
                  { key: key(), id: null, label: "", price: price || "0", sku: null, initialQuantity: "0", existing: null },
                ])
              }
            >
              옵션 추가
            </Button>
            <p className="text-[13px] text-muted">
              SKU · 초기 재고는 새 SKU 에만 입력합니다. 이미 있는 SKU 의 재고는{" "}
              <LocaleLink href="/admin/inventory" className="text-ink underline underline-offset-2">
                마스터 재고에서 조정
              </LocaleLink>
              하세요.
            </p>
          </div>
        </Section>

        <Section title="이미지" description="첫 번째 이미지가 목록 썸네일이 됩니다.">
          <FormField label="갤러리 이미지">
            <GalleryField productId={productId} rows={images} onChange={setImages} disabled={readOnly} />
          </FormField>
          <FormField label="상세 이미지">
            <DetailImageField
              productId={productId}
              src={detailImage}
              onChange={setDetailImage}
              onUploadingChange={setDetailUploading}
              disabled={readOnly}
            />
          </FormField>
        </Section>

        <Section title="상세 설명">
          <div className="grid gap-5 md:grid-cols-2">
            <FormField label="헤드카피 (줄마다 한 줄)">
              <TextArea rows={4} value={detailHeading} onChange={(event) => setDetailHeading(event.target.value)} placeholder={"2026 GEN.G\nPRO KIT"} />
            </FormField>
            <FormField label="특징 (줄마다 한 항목)">
              <TextArea rows={4} value={highlights} onChange={(event) => setHighlights(event.target.value)} placeholder="흡습속건 원단" />
            </FormField>
          </div>
        </Section>

        <Section
          title="스펙 · 안내"
          description="분류별 표준 템플릿을 적용하면 비어 있는 항목만 채웁니다 (작성한 내용은 그대로 둡니다)."
          actions={
            !readOnly && (
              <Button tone="outline-strong" size="sm" onClick={fillTemplate} disabled={!category} title={category ? undefined : "분류를 먼저 고르세요"}>
                템플릿 적용{category ? ` · ${CATEGORY_LABEL[category]}` : ""}
              </Button>
            )
          }
        >
          <FormField label="스펙">
            <div className="flex flex-col gap-2">
              {specs.map((row, index) => (
                <div key={row.key} className="grid grid-cols-[180px_1fr_auto] items-center gap-2">
                  <BoxField
                    value={row.label}
                    onChange={(event) => setSpecs((c) => c.map((r) => (r.key === row.key ? { ...r, label: event.target.value } : r)))}
                    placeholder="항목 (예: Material)"
                    className={smallField}
                    aria-label={`${index + 1}번째 스펙 항목`}
                  />
                  <BoxField
                    value={row.value}
                    onChange={(event) => setSpecs((c) => c.map((r) => (r.key === row.key ? { ...r, value: event.target.value } : r)))}
                    placeholder="값"
                    className={smallField}
                    aria-label={`${index + 1}번째 스펙 값`}
                  />
                  <span className="flex gap-1">
                    <Button tone="outline" size="sm" onClick={() => setSpecs((c) => moveRow(c, index, -1))} disabled={index === 0} aria-label="위로">
                      ↑
                    </Button>
                    <Button tone="outline" size="sm" onClick={() => setSpecs((c) => moveRow(c, index, 1))} disabled={index === specs.length - 1} aria-label="아래로">
                      ↓
                    </Button>
                    <Button tone="outline" size="sm" onClick={() => setSpecs((c) => c.filter((r) => r.key !== row.key))}>
                      삭제
                    </Button>
                  </span>
                </div>
              ))}
              <div>
                <Button tone="outline" size="sm" onClick={() => setSpecs((c) => [...c, { key: key(), label: "", value: "" }])}>
                  스펙 추가
                </Button>
              </div>
            </div>
          </FormField>

          <FormField label="하단 안내 (배송 · 교환 · 사이즈 등)">
            <div className="flex flex-col gap-3">
              {guides.map((row, index) => (
                <div key={row.key} className="flex flex-col gap-2 rounded-field border border-line p-3">
                  <div className="flex items-center gap-2">
                    <BoxField
                      value={row.label}
                      onChange={(event) => setGuides((c) => c.map((r) => (r.key === row.key ? { ...r, label: event.target.value } : r)))}
                      placeholder="제목 (예: 배송 안내)"
                      className={smallField}
                      aria-label={`${index + 1}번째 안내 제목`}
                    />
                    <Button tone="outline" size="sm" onClick={() => setGuides((c) => moveRow(c, index, -1))} disabled={index === 0} aria-label="위로">
                      ↑
                    </Button>
                    <Button tone="outline" size="sm" onClick={() => setGuides((c) => moveRow(c, index, 1))} disabled={index === guides.length - 1} aria-label="아래로">
                      ↓
                    </Button>
                    <Button tone="outline" size="sm" onClick={() => setGuides((c) => c.filter((r) => r.key !== row.key))}>
                      삭제
                    </Button>
                  </div>
                  <TextArea
                    rows={4}
                    value={row.content}
                    onChange={(event) => setGuides((c) => c.map((r) => (r.key === row.key ? { ...r, content: event.target.value } : r)))}
                    aria-label={`${index + 1}번째 안내 내용`}
                  />
                </div>
              ))}
              <div>
                <Button tone="outline" size="sm" onClick={() => setGuides((c) => [...c, { key: key(), label: "", content: "" }])}>
                  안내 추가
                </Button>
              </div>
            </div>
          </FormField>
        </Section>
      </fieldset>

      {!readOnly && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-white py-4">
          {state.error && <p className="mr-auto text-[13px] text-sale">{state.error}</p>}
          {!state.error && state.savedId && !state.created && <p className="mr-auto text-[13px] text-ink">저장되었습니다.</p>}
          {uploading && <p className="text-[13px] text-muted">이미지 업로드가 끝나면 저장할 수 있습니다.</p>}
          <LocaleLink href="/admin/products" className="text-[14px] text-muted underline-offset-2 hover:underline">
            목록으로
          </LocaleLink>
          <Button type="submit" size="lg" disabled={pending || uploading} className="min-w-[160px]">
            {pending ? "저장 중…" : product ? "변경 저장" : "상품 등록"}
          </Button>
        </div>
      )}
    </form>
  );
}
