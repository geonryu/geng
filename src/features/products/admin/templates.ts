/**
 * 상품 등록 표준 템플릿 (REQ004-01) · 상품 어드민 공용 상수.
 * 클라이언트 폼과 서버 액션이 함께 쓴다 — 서버 전용 import 를 두지 않는다.
 */

export const PRODUCT_CATEGORIES = ["pro", "genrang", "goods", "collab"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  pro: "Pro Kit",
  genrang: "젠랑이",
  goods: "굿즈",
  collab: "콜라보",
};

export const PRODUCT_STATUSES = ["draft", "display", "on_sale", "sale_ended", "hidden"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const STATUS_LABEL: Record<ProductStatus, string> = {
  draft: "임시저장",
  display: "진열(판매전)",
  on_sale: "판매중",
  sale_ended: "판매종료",
  hidden: "숨김",
};

export const STATUS_TONE: Record<ProductStatus, "neutral" | "active" | "attention" | "disabled"> = {
  draft: "neutral",
  display: "neutral",
  on_sale: "active",
  sale_ended: "disabled",
  hidden: "disabled",
};

export function isProductStatus(value: string): value is ProductStatus {
  return (PRODUCT_STATUSES as readonly string[]).includes(value);
}

export function isProductCategory(value: string): value is ProductCategory {
  return (PRODUCT_CATEGORIES as readonly string[]).includes(value);
}

export const DEFAULT_SHIPPING_NOTICE = "3,000원 (70,000원 이상 무료배송)";

/** 스토어프론트에서 상세가 보이는 상태 (products_public_read 정책과 같다) */
export const PUBLIC_STATUSES: readonly ProductStatus[] = ["display", "on_sale", "sale_ended"];

/** 이름 → slug. 영문·숫자만 남는다 (한글 이름이면 비어서 직접 입력해야 한다). */
export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SKU_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

/** SKU 자동 생성 — UPPER(slug)-LABEL, A-Z0-9- 만 남긴다. */
export function makeSku(slug: string, label?: string) {
  const clean = (value: string) =>
    value
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  return [clean(slug), label ? clean(label) : ""].filter(Boolean).join("-").slice(0, 64);
}

// ── 표준 템플릿 ─────────────────────────────────────────────────────────

export type ProductTemplate = {
  specLabels: string[];
  guides: { label: string; content: string }[];
};

const SHIPPING_GUIDE = {
  label: "배송 안내",
  content: [
    "배송비 3,000원 (70,000원 이상 구매 시 무료배송)",
    "결제 완료 후 영업일 기준 2~5일 이내 출고됩니다.",
    "제작 상품·예약 상품은 상세 안내에 적힌 출고일을 따릅니다.",
    "도서산간 지역은 추가 배송비가 발생할 수 있습니다.",
  ].join("\n"),
};

const RETURN_GUIDE = {
  label: "교환·반품 안내",
  content: [
    "상품 수령 후 7일 이내에 교환·반품을 신청할 수 있습니다.",
    "단순 변심에 의한 교환·반품 시 왕복 배송비는 고객 부담입니다.",
    "마킹·커스텀 제작 상품, 착용·세탁·훼손된 상품은 교환·반품이 어렵습니다.",
    "상품 불량·오배송은 배송비를 포함해 전액 판매자가 부담합니다.",
  ].join("\n"),
};

const SIZE_GUIDE = {
  label: "사이즈 안내",
  content: [
    "사이즈는 측정 방법에 따라 1~3cm 오차가 있을 수 있습니다.",
    "S / M / L / XL / 2XL — 가슴단면 · 총장 · 소매길이 실측표를 확인하세요.",
    "평소 사이즈보다 여유 있게 입으려면 한 치수 크게 고르세요.",
  ].join("\n"),
};

const CARE_GUIDE = {
  label: "취급 주의사항",
  content: [
    "직사광선과 습기를 피해 보관하세요.",
    "제품 특성상 이미지와 실제 색상이 다소 다를 수 있습니다.",
  ].join("\n"),
};

export const PRODUCT_TEMPLATES: Record<ProductCategory, ProductTemplate> = {
  pro: {
    specLabels: ["Style No", "Material", "Fit", "Color", "제조국"],
    guides: [SHIPPING_GUIDE, RETURN_GUIDE, SIZE_GUIDE],
  },
  genrang: {
    specLabels: ["Style No", "Material", "Size", "제조국"],
    guides: [SHIPPING_GUIDE, RETURN_GUIDE, CARE_GUIDE],
  },
  goods: {
    specLabels: ["Style No", "Material", "Size", "제조국"],
    guides: [SHIPPING_GUIDE, RETURN_GUIDE, CARE_GUIDE],
  },
  collab: {
    specLabels: ["Style No", "Material", "Fit", "Collaboration", "제조국"],
    guides: [SHIPPING_GUIDE, RETURN_GUIDE, SIZE_GUIDE],
  },
};

/**
 * 템플릿 적용 — 비어 있는 것만 채운다. 이미 있는 라벨은 건드리지 않고,
 * 없는 라벨만 뒤에 붙인다 (운영자가 쓴 값을 덮어쓰지 않는다).
 */
export function applyTemplate<S extends { label: string; value: string }, G extends { label: string; content: string }>(
  category: ProductCategory,
  specs: S[],
  guides: G[],
  make: { spec: (label: string) => S; guide: (label: string, content: string) => G },
): { specs: S[]; guides: G[] } {
  const template = PRODUCT_TEMPLATES[category];
  const keptSpecs = specs.filter((row) => row.label.trim() || row.value.trim());
  const specLabels = new Set(keptSpecs.map((row) => row.label.trim()));
  const keptGuides = guides.filter((row) => row.label.trim() || row.content.trim());
  const guideLabels = new Set(keptGuides.map((row) => row.label.trim()));

  return {
    specs: [...keptSpecs, ...template.specLabels.filter((label) => !specLabels.has(label)).map(make.spec)],
    guides: [
      ...keptGuides.map((row) => {
        // 라벨만 있고 내용이 빈 안내는 템플릿 내용으로 채운다
        const preset = template.guides.find((g) => g.label === row.label.trim());
        return preset && !row.content.trim() ? { ...row, content: preset.content } : row;
      }),
      ...template.guides.filter((g) => !guideLabels.has(g.label)).map((g) => make.guide(g.label, g.content)),
    ],
  };
}
