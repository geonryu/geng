import { cache } from "react";

import { PRODUCT_DETAILS } from "@/app/[locale]/(storefront)/products/[slug]/product-detail-data";
import type { ProductDetail, ProductQuestion, ProductReview } from "@/features/products/detail-types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** 옵션이 없는 상품의 단일 선택지 id — 장바구니·주문에서는 option_id = null 로 바뀐다. */
export const NO_OPTION_ID = "none";

export type ProductDetailResult = {
  detail: ProductDetail;
  /** DB 상품이면 id, 목업이면 null */
  productId: string | null;
  /** 판매중(on_sale)인 DB 상품만 장바구니·구매가 가능하다 */
  purchasable: boolean;
};

const SHIPPING_NOTICE_DEFAULT = "3,000원 (70,000원 이상 무료배송)";

/**
 * 상품상세 조회. 공개 진열 상태(display · on_sale · sale_ended)만 RLS 로 읽힌다.
 * DB 에 없으면 시안 목업으로 폴백하되, 목업은 구매할 수 없다.
 */
export const getProductBySlug = cache(async (slug: string): Promise<ProductDetailResult | null> => {
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, slug, name, price, status, shipping_notice, thumbnail_src, detail_heading, highlights, detail_image_src, " +
          "product_options(id, label, price, sort_order), product_images(id, src, alt, sort_order), " +
          "product_specs(label, value, sort_order), product_guides(id, label, content, sort_order)",
      )
      .eq("slug", slug)
      .maybeSingle();

    if (!error && data) return { ...toDetail(data as unknown as ProductRow), productId: (data as unknown as ProductRow).id };
  }

  const mock = PRODUCT_DETAILS[slug];
  return mock ? { detail: mock, productId: null, purchasable: false } : null;
});

type Sorted = { sort_order: number };
type ProductRow = {
  id: string;
  slug: string;
  name: string;
  price: number;
  status: string;
  shipping_notice: string | null;
  thumbnail_src: string | null;
  detail_heading: string[] | null;
  highlights: string[] | null;
  detail_image_src: string | null;
  product_options: ({ id: string; label: string; price: number } & Sorted)[];
  product_images: ({ id: string; src: string; alt: string } & Sorted)[];
  product_specs: ({ label: string; value: string } & Sorted)[];
  product_guides: ({ id: string; label: string; content: string } & Sorted)[];
};

const bySort = (a: Sorted, b: Sorted) => a.sort_order - b.sort_order;

function toDetail(row: ProductRow): Omit<ProductDetailResult, "productId"> {
  const options = [...(row.product_options ?? [])].sort(bySort).map(({ id, label, price }) => ({ id, label, price }));
  const images = [...(row.product_images ?? [])].sort(bySort);

  return {
    purchasable: row.status === "on_sale",
    detail: {
      slug: row.slug,
      name: row.name,
      price: row.price,
      shippingNotice: row.shipping_notice ?? SHIPPING_NOTICE_DEFAULT,
      breadcrumb: [{ label: "홈", href: "/" }, { label: "SHOP", href: "/shop" }, { label: row.name }],
      gallery:
        images.length > 0
          ? images.map(({ id, src, alt }) => ({ id, src, alt: alt || row.name }))
          : row.thumbnail_src
            ? [{ id: "thumb", src: row.thumbnail_src, alt: row.name }]
            : [],
      options: options.length > 0 ? options : [{ id: NO_OPTION_ID, label: row.name, price: row.price }],
      detailHeading: row.detail_heading ?? [row.name],
      specs: [...(row.product_specs ?? [])].sort(bySort).map(({ label, value }) => ({ label, value })),
      highlights: row.highlights ?? [],
      detailImageSrc: row.detail_image_src ?? "",
      reviews: [],
      questions: [],
      guides: [...(row.product_guides ?? [])].sort(bySort).map(({ id, label, content }) => ({ id, label, content })),
    },
  };
}

/**
 * 상품후기 · Q&A — 상품 조회(getProductBySlug)와 따로 부른다. 비밀글 처리가 보는 사람에 따라
 * 달라져서, 요청 단위 cache 로 묶인 상품 조회에 섞지 않는다.
 *
 * 비밀글은 RLS 가 공개 읽기라 본문 가리기를 여기서 한다: 작성자가 아니면 제목 · 본문 · 답변을
 * 내려보내지 않는다.
 */
export const getProductFeedback = cache(
  async (
    productId: string,
    viewerId: string | null,
  ): Promise<{ reviews: ProductReview[]; questions: ProductQuestion[] }> => {
    if (!hasSupabaseEnv()) return { reviews: [], questions: [] };

    const supabase = await createClient();
    const [reviews, questions] = await Promise.all([
      supabase
        .from("product_reviews")
        .select("id, author, option_label, title, body, image_src, rating, created_at")
        .eq("product_id", productId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("product_questions")
        .select("id, member_id, status, secret, title, author, body, answer_body, answered_at, created_at")
        .eq("product_id", productId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const reviewRows = (reviews.data ?? []) as {
      id: string;
      author: string;
      option_label: string | null;
      title: string | null;
      body: string;
      image_src: string | null;
      rating: number | null;
      created_at: string;
    }[];

    const questionRows = (questions.data ?? []) as {
      id: string;
      member_id: string | null;
      status: "pending" | "answered";
      secret: boolean;
      title: string;
      author: string;
      body: string | null;
      answer_body: string[] | null;
      answered_at: string | null;
      created_at: string;
    }[];

    return {
      reviews: reviewRows.map((row) => ({
        id: row.id,
        author: maskAuthor(row.author),
        date: dotDate(row.created_at),
        option: row.option_label ?? "-",
        title: row.title ?? "",
        body: row.body,
        imageSrc: row.image_src ?? undefined,
        rating: row.rating ?? undefined,
      })),
      questions: questionRows.map((row) => {
        const mine = viewerId !== null && row.member_id === viewerId;
        const hidden = row.secret && !mine;
        return {
          id: row.id,
          status: row.status === "answered" ? "답변완료" : "답변대기",
          secret: row.secret,
          mine,
          title: hidden ? "비밀글 입니다." : row.title,
          body: hidden ? undefined : (row.body ?? undefined),
          author: maskAuthor(row.author),
          date: dotDate(row.created_at),
          answer:
            !hidden && row.answer_body && row.answer_body.length > 0
              ? { body: row.answer_body, date: dotDate(row.answered_at ?? row.created_at) }
              : undefined,
        } satisfies ProductQuestion;
      }),
    };
  },
);

/** 저장된 작성자 표기가 이미 마스킹(류****)돼 있으면 그대로, 아니면 첫 글자만 남긴다. */
function maskAuthor(author: string) {
  if (author.includes("*")) return author;
  return `${author.slice(0, 1)}****`;
}

/** "2026.08.29" (KST) */
function dotDate(value: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(value)).replace(/-/g, ".");
}
