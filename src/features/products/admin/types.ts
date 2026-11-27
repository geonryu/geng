import type { ProductCategory, ProductStatus } from "@/features/products/admin/templates";

/** 상품 등록·수정 폼이 서버 액션으로 보내는 값 (hidden input 에 JSON 으로 싣는다) */
export type ProductPayload = {
  /** 신규는 클라이언트가 미리 만든 id — 이미지 업로드 경로와 재시도 멱등에 쓴다 */
  id: string;
  name: string;
  slug: string;
  category: ProductCategory | null;
  price: number;
  originalPrice: number | null;
  status: ProductStatus;
  shippingNotice: string;
  detailHeading: string[];
  highlights: string[];
  detailImageSrc: string | null;
  options: { id: string | null; label: string; price: number; sku: string; initialQuantity: number }[];
  /** 옵션이 없을 때의 단일 SKU */
  baseSku: { sku: string; initialQuantity: number };
  images: { src: string; alt: string }[];
  specs: { label: string; value: string }[];
  guides: { label: string; content: string }[];
};

export type ProductFormState = { error?: string; savedId?: string; created?: boolean };

/** 수정 화면이 폼에 넘기는 현재 값 */
export type AdminProductDetail = {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory | null;
  price: number;
  originalPrice: number | null;
  status: ProductStatus;
  source: "draft" | "mirror";
  externalChannel: string | null;
  externalProductId: string | null;
  shippingNotice: string | null;
  thumbnailSrc: string | null;
  detailHeading: string[];
  highlights: string[];
  detailImageSrc: string | null;
  updatedAt: string;
  options: { id: string; label: string; price: number; sortOrder: number }[];
  images: { src: string; alt: string }[];
  specs: { label: string; value: string }[];
  guides: { label: string; content: string }[];
  /** 이 상품에 연결된 SKU — optionId null 은 옵션 없는 단일 SKU */
  skus: { sku: string; optionId: string | null; quantity: number }[];
};
