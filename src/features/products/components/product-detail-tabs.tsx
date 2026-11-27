"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";

import { Button, buttonClass, moreButtonClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { ChevronToggleIcon } from "@/components/ui/icons";
import { LocaleLink } from "@/components/ui/locale-link";
import { BoxField } from "@/components/ui/text-field";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { createProductQuestion, type QuestionFormState } from "@/features/products/question-actions";
import { localeHref } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";
import { cn } from "@/lib/utils/cn";
import type {
  ProductDetail,
  ProductQuestion,
  ProductReview,
} from "@/features/products/detail-types";

/**
 * 상품설명 · 상품후기 · Q&A — node 277:8600(탭) + 277:5421 / 277:5740 / 277:8375(본문)
 * 시안 5종은 이 탭의 상태 변형이었다. 탭 라벨에는 건수가 붙는다 (node 277:5730).
 */
export function ProductDetailTabs({
  product,
  productId = null,
  isMember = false,
}: {
  product: ProductDetail;
  /** DB 상품 id. 시안 목업(null)이면 Q&A 작성 폼을 숨긴다 */
  productId?: string | null;
  isMember?: boolean;
}) {
  const [tab, setTab] = useState("description");

  const tabs = [
    { id: "description", label: "상품설명" },
    { id: "review", label: "상품후기", count: product.reviews.length },
    { id: "qna", label: "Q&A", count: product.questions.length },
  ];

  return (
    <section className="flex flex-col">
      <UnderlineTabs items={tabs} activeId={tab} onSelect={setTab} />

      {tab === "description" && <DescriptionPanel product={product} />}
      {tab === "review" && <ReviewPanel reviews={product.reviews} />}
      {tab === "qna" && (
        <QnaPanel
          questions={product.questions}
          productId={productId}
          isMember={isMember}
          slug={product.slug}
        />
      )}
    </section>
  );
}

/** 상품설명 — node 277:5421 (접힌 상태) / 277:8607 (펼친 상태) */
function DescriptionPanel({ product }: { product: ProductDetail }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="flex flex-col">
      <div
        className={cn(
          "relative w-full overflow-hidden",
          !expanded && "max-h-[720px]",
        )}
      >
        <div className="flex flex-col items-start gap-10 py-10">
          <div className="flex flex-col gap-5 px-5 text-ink lg:px-0">
            {product.detailHeading.map((line, index) => (
              <p
                key={line}
                className={cn(
                  "font-bold",
                  index === 0 ? "text-[20px]" : "text-[24px]",
                )}
              >
                {line}
              </p>
            ))}
          </div>

          <dl className="flex w-full flex-col gap-2 px-5 text-[14px] lg:px-0">
            {product.specs.map((spec) => (
              <div key={spec.label} className="flex gap-6">
                <dt className="w-[70px] shrink-0 font-bold text-ink">
                  {spec.label}
                </dt>
                <dd className="text-muted">{spec.value}</dd>
              </div>
            ))}
          </dl>

          <hr className="w-full border-line" />

          <ul className="flex w-full flex-col gap-2 px-5 text-[14px] text-muted lg:px-0">
            {product.highlights.map((line) => (
              <li key={line}>- {line}</li>
            ))}
          </ul>

          <div className="relative w-full">
            <Image
              src={product.detailImageSrc}
              alt=""
              width={1140}
              height={5620}
              sizes="(max-width: 1024px) 100vw, 1140px"
              className="h-auto w-full"
            />
          </div>
        </div>

        {/* 접힌 상태에서는 아래를 흰색으로 흐린다 — node 277:5424 */}
        {!expanded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-white" />
        )}
      </div>

      <div className="flex justify-center px-5 pb-[30px] lg:px-0">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className={moreButtonClass()}
        >
          상품설명 {expanded ? "접기" : "더보기"}
          <ChevronToggleIcon
            direction={expanded ? "up" : "down"}
            className="size-3"
          />
        </button>
      </div>
    </div>
  );
}

/** 상품후기 — node 277:5740 */
function ReviewPanel({ reviews }: { reviews: ProductReview[] }) {
  return (
    <div className="flex flex-col items-center gap-5 pt-5">
      {/* 후기는 배송완료 주문 상품에서만 쓸 수 있어 마이페이지 > 상품후기에서 작성한다 */}
      <LocaleLink
        href="/mypage/reviews"
        className={buttonClass({ tone: "solid", size: "md", fullWidth: true, className: "font-bold" })}
      >
        상품후기 작성
      </LocaleLink>

      {reviews.length === 0 && (
        <p className="w-full border-b border-line px-5 py-10 text-center text-[14px] text-muted">
          아직 작성된 상품후기가 없습니다.
        </p>
      )}

      <ul className="w-full">
        {reviews.map((review) => (
          <li
            key={review.id}
            className="flex flex-col gap-3 border-b border-line px-5 py-6 last:border-b-0"
          >
            <div className="flex flex-col gap-[6px]">
              <p className="text-[14px] text-ink">{review.author}</p>
              <p className="flex items-center gap-2 text-[12px] text-muted">
                {review.rating !== undefined && <Rating value={review.rating} />}
                {review.date}
              </p>
            </div>
            <p className="text-[14px] font-medium text-muted">
              [옵션] {review.option}
            </p>
            <div className="flex flex-col gap-[6px] text-[14px] text-ink">
              <p className="font-medium">{review.title}</p>
              <p>{review.body}</p>
            </div>
            {review.imageSrc && (
              <div className="relative size-[76px] overflow-hidden rounded-field">
                <Image
                  src={review.imageSrc}
                  alt=""
                  fill
                  sizes="76px"
                  className="object-cover"
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Q&A — node 277:8375 */
function QnaPanel({
  questions,
  productId,
  isMember,
  slug,
}: {
  questions: ProductQuestion[];
  productId: string | null;
  isMember: boolean;
  slug: string;
}) {
  const [writing, setWriting] = useState(false);
  const locale = useLocale();
  const loginHref = `/login?next=${encodeURIComponent(localeHref(locale, `/products/${slug}`))}`;

  return (
    <div className="flex flex-col items-center gap-5 pt-5">
      {productId && !isMember ? (
        <LocaleLink
          href={loginHref}
          className={buttonClass({ tone: "solid", size: "md", fullWidth: true, className: "font-bold" })}
        >
          로그인 후 상품 문의
        </LocaleLink>
      ) : (
        <Button
          tone="solid"
          size="md"
          fullWidth
          className="font-bold"
          disabled={!productId}
          aria-expanded={writing}
          onClick={() => setWriting((value) => !value)}
        >
          상품 문의
        </Button>
      )}

      {productId && isMember && writing && (
        <QuestionForm productId={productId} onDone={() => setWriting(false)} />
      )}

      {questions.length === 0 && (
        <p className="w-full border-b border-line px-5 py-10 text-center text-[14px] text-muted">
          아직 등록된 문의가 없습니다.
        </p>
      )}

      <ul className="w-full">
        {questions.map((question) => (
          <li key={question.id} className="flex flex-col">
            <div className="flex flex-col gap-3 border-b border-line px-5 py-6">
              <p className="text-[14px] font-bold text-ink">
                {question.status}
              </p>
              <p className="flex items-center gap-1 text-[14px] text-ink">
                {question.secret && <LockGlyph />}
                {question.title}
              </p>
              {question.body && (
                <p className="text-[14px] whitespace-pre-line text-muted">{question.body}</p>
              )}
              <p className="flex gap-1 text-muted">
                <span className="text-[14px]">{question.author}</span>
                <span className="text-[12px]">{question.date}</span>
              </p>
            </div>

            {question.answer && (
              <div className="flex flex-col gap-3 bg-surface-soft px-5 py-6">
                <p className="text-[14px] font-bold text-ink">답변</p>
                <div className="text-[14px] text-ink">
                  {question.answer.body.map((line, index) => (
                    <p key={`${index}-${line}`}>{line}</p>
                  ))}
                </div>
                <p className="text-[12px] text-muted">{question.answer.date}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Q&A 작성 폼 — 시안 없음. 상품상세 구매 패널과 같은 입력 · 버튼 토큰만 쓴다. */
function QuestionForm({ productId, onDone }: { productId: string; onDone: () => void }) {
  const [state, action, pending] = useActionState<QuestionFormState, FormData>(createProductQuestion, {});
  const [secret, setSecret] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    formRef.current?.reset();
    onDone();
  }, [state.ok, onDone]);

  return (
    <form ref={formRef} action={action} className="flex w-full flex-col gap-4 rounded-field border border-line p-5">
      <input type="hidden" name="productId" value={productId} />
      <FormField label="제목" required>
        <BoxField name="title" maxLength={100} required placeholder="제목을 입력해 주세요" />
      </FormField>
      <FormField label="문의 내용" required>
        <textarea
          name="body"
          required
          minLength={5}
          maxLength={2000}
          placeholder="사이즈 · 재입고 · 배송 등 상품에 대해 궁금한 점을 남겨주세요."
          className="min-h-[120px] w-full resize-y rounded-field border border-line bg-white px-5 py-[14px] text-[14px] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
        />
      </FormField>
      <label className="flex items-center gap-2">
        <Checkbox shape="circle" name="secret" checked={secret} onChange={() => setSecret((value) => !value)} />
        <span className="text-[14px] text-muted">비밀글로 문의하기</span>
      </label>
      {state.error && <p className="text-[13px] text-sale">{state.error}</p>}
      <div className="flex gap-2">
        <Button type="button" tone="outline" size="md" className="flex-1" onClick={onDone}>
          취소
        </Button>
        <Button type="submit" tone="solid" size="md" className="flex-1" disabled={pending}>
          {pending ? "등록 중…" : "문의 등록"}
        </Button>
      </div>
    </form>
  );
}

/** 별점 — 시안 없음. ink 채움 / line 빈칸, 12px. */
function Rating({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`별점 ${value}점`} className="flex text-[12px] leading-none">
      {[1, 2, 3, 4, 5].map((index) => (
        <span key={index} aria-hidden="true" className={index <= value ? "text-ink" : "text-line"}>
          ★
        </span>
      ))}
    </span>
  );
}

/** 비밀글 자물쇠 — node 277:8388 */
function LockGlyph() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="size-4 shrink-0"
    >
      <rect
        x="3.5"
        y="7"
        width="9"
        height="7"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path
        d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
