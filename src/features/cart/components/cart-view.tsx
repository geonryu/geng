"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { LocaleLink } from "@/components/ui/locale-link";

import { Button, buttonClass } from "@/components/ui/button";
import { NoticeBox } from "@/components/ui/notice-box";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { SummaryBar } from "@/components/ui/summary-bar";
import { CartEmpty } from "@/features/cart/components/cart-empty";
import { removeCartItems, setCartQuantity } from "@/features/cart/actions";
import { CartTable } from "@/features/cart/components/cart-table";
import type { CartLine } from "@/features/cart/types";
import { FREE_SHIPPING_THRESHOLD, shippingFeeFor } from "@/features/checkout/pricing";
import { localeHref } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";
import { formatWon } from "@/lib/utils/price";

/**
 * 장바구니 — node 277:7622(상품있음) · 277:6305(상품없음)
 * 국내/해외 배송 탭, 무료배송 안내, 목록, 합계 바, 주문 버튼, 이용안내 순으로 쌓인다.
 *
 * 수량·삭제는 화면을 먼저 바꾸고 서버 액션으로 저장한다. 여기 합계는 안내용이며,
 * 결제 금액은 주문 생성 시 서버가 DB 가격으로 다시 계산한다.
 */

const NOTICE = [
  "장바구니와 관심상품을 이용하여 원하시는 상품만 주문하거나 관심상품으로 등록하실 수 있습니다.",
  "해외배송 상품과 국내배송 상품은 함께 결제하실 수 없으니 장바구니 별로 따로 결제해 주시기 바랍니다.",
  "해외배송 가능 상품의 경우 국내배송 장바구니에 담았다가 해외배송 장바구니로 이동하여 결제하실 수 있습니다.",
];

export function CartView({ initialLines }: { initialLines: CartLine[] }) {
  const [tab, setTab] = useState("domestic");
  const [lines, setLines] = useState(initialLines);
  const [selectedIds, setSelectedIds] = useState(
    initialLines.filter((line) => line.purchasable).map((line) => line.id),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const locale = useLocale();

  const save = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const result = await action();
      setMessage(result.ok ? null : (result.message ?? "저장하지 못했습니다."));
      if (!result.ok) router.refresh();
    });

  const order = (ids: string[]) => {
    const orderable = lines.filter((line) => ids.includes(line.id) && line.purchasable).map((line) => line.id);
    if (orderable.length === 0) {
      setMessage("주문할 상품을 선택해주세요.");
      return;
    }
    router.push(localeHref(locale, `/checkout?items=${orderable.join(",")}`));
  };

  const domesticLines = tab === "domestic" ? lines : [];

  const toggle = (id: string) =>
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
    );

  const toggleAll = () =>
    setSelectedIds((ids) =>
      ids.length === lines.length ? [] : lines.map((line) => line.id),
    );

  const changeQuantity = (id: string, delta: number) => {
    const line = lines.find((item) => item.id === id);
    if (!line) return;
    const quantity = Math.min(99, Math.max(1, line.quantity + delta));
    if (quantity === line.quantity) return;
    setLines((items) => items.map((item) => (item.id === id ? { ...item, quantity } : item)));
    save(() => setCartQuantity(id, quantity));
  };

  const remove = (id: string) => {
    setLines((items) => items.filter((line) => line.id !== id));
    setSelectedIds((ids) => ids.filter((value) => value !== id));
    save(() => removeCartItems([id]));
  };

  const removeSelected = () => {
    if (selectedIds.length === 0) return;
    const ids = selectedIds;
    setLines((items) => items.filter((line) => !ids.includes(line.id)));
    setSelectedIds([]);
    save(() => removeCartItems(ids));
  };

  const selectedLines = domesticLines.filter(
    (line) => selectedIds.includes(line.id) && line.purchasable,
  );
  const itemTotal = selectedLines.reduce(
    (sum, line) => sum + line.price * line.quantity,
    0,
  );
  const shipping = shippingFeeFor(itemTotal);
  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - itemTotal);

  return (
    <div className="flex flex-col gap-[50px]">
      <div className="flex flex-col gap-6">
        <SegmentedToggle
          items={[
            { id: "domestic", label: "국내배송", suffix: `(${lines.length})` },
            { id: "overseas", label: "해외배송", suffix: "(0)" },
          ]}
          activeId={tab}
          onSelect={setTab}
        />

        {domesticLines.length === 0 ? (
          <CartEmpty />
        ) : (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            {/* 무료배송 안내 — node 277:7633 */}
            <div className="flex items-center gap-3">
              <span className="flex size-[45px] shrink-0 items-center justify-center rounded-full bg-surface-soft">
                <Image
                  src="/assets/icons/free-shipping.svg"
                  alt=""
                  width={28}
                  height={13}
                  unoptimized
                />
              </span>
              <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] text-ink">
                  {remaining > 0 ? (
                    <>
                      <span className="font-bold">{formatWon(remaining)}원</span>{" "}
                      더 담으면 <span className="font-bold">무료배송</span>{" "}
                      이에요!
                    </>
                  ) : (
                    <span className="font-bold">무료배송 대상이에요!</span>
                  )}
                </p>
                <LocaleLink href="/shop" className={buttonClass({ size: "sm", tone: "outline" })}>
                  상품 추가하기
                </LocaleLink>
              </div>
            </div>

            <CartTable
              lines={domesticLines}
              selectedIds={selectedIds}
              onToggle={toggle}
              onToggleAll={toggleAll}
              onQuantityChange={changeQuantity}
              onRemove={remove}
            />

            {/* 선택 상품 동작 — node 277:7713 */}
            <div className="flex flex-wrap items-start gap-3 border-t border-line pt-3">
              <div className="flex flex-1 flex-wrap items-center gap-[10px]">
                <Button size="sm" tone="muted" onClick={removeSelected}>
                  선택 상품 삭제
                </Button>
              </div>
            </div>

            <div className="mt-6">
              <SummaryBar
                cells={[
                  { label: "상품 총 금액", amount: formatWon(itemTotal) },
                  { label: "배송비", amount: formatWon(shipping) },
                  {
                    label: "결제 예정 금액",
                    amount: formatWon(itemTotal + shipping),
                    emphasis: true,
                  },
                ]}
              />
            </div>

            {/* 주문 버튼 — node 277:7760 */}
            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:justify-end">
              <LocaleLink
                href="/"
                className={buttonClass({
                  tone: "outline",
                  size: "md",
                  className: "sm:w-[267px]",
                })}
              >
                계속 쇼핑하기
              </LocaleLink>
              <Button
                size="md"
                tone="outline-strong"
                className="sm:w-[267px]"
                disabled={pending}
                onClick={() => order(selectedIds)}
              >
                선택상품 주문하기
              </Button>
              <Button
                size="md"
                tone="solid"
                className="sm:w-[267px]"
                disabled={pending}
                onClick={() => order(lines.map((line) => line.id))}
              >
                전체상품 주문하기
              </Button>
            </div>
            {message && (
              <p role="alert" className="text-right text-[13px] text-sale">
                {message}
              </p>
            )}
          </div>
        )}
      </div>

      <NoticeBox title="장바구니 이용안내" items={NOTICE} />
    </div>
  );
}
