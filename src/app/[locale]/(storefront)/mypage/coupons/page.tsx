import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { InfoStrip } from "@/components/ui/info-strip";
import { NoticeBox } from "@/components/ui/notice-box";
import { MyPageShell } from "@/features/account/components/mypage-shell";
import { getCurrentMember, getMemberSummary } from "@/features/account/queries";
import { CouponCodeForm } from "@/features/rewards/components/coupon-code-form";
import { couponBenefitText } from "@/features/rewards/format";
import { listMemberCoupons } from "@/features/rewards/queries";
import { loginPath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = {
  title: "할인쿠폰 | Gen.G Online Store",
};

/**
 * 할인쿠폰 — **Figma 시안 없음**. 나의 적립금(node 277:6916)의 "요약 스트립 + 목록" 구성을 따른다.
 * 쿠폰은 주문서에서 1장 적용된다 (create_order). 주문이 취소되면 유효기간 안의 쿠폰은 되돌아온다.
 */
export default async function MyPageCouponsPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/mypage/coupons"));

  const [summary, coupons] = await Promise.all([getMemberSummary(member.id), listMemberCoupons(member.id)]);
  const usable = coupons.filter((coupon) => coupon.usable);
  const used = coupons.filter((coupon) => coupon.usedAt !== null);
  const expired = coupons.filter((coupon) => !coupon.usable && coupon.usedAt === null);

  return (
    <>
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "마이페이지", href: "/mypage" },
          { label: "할인쿠폰" },
        ]}
      />

      <MyPageShell member={member} summary={summary} activeHref="/mypage/coupons">
        <InfoStrip
          cells={[
            { label: "사용 가능 쿠폰", value: `${usable.length}장` },
            { label: "사용 완료", value: `${used.length}장` },
            { label: "기간 만료", value: `${expired.length}장` },
          ]}
        />

        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">쿠폰 등록</h2>
          <CouponCodeForm />
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-[16px] font-bold text-ink">보유 쿠폰</h2>
          {coupons.length === 0 ? (
            <EmptyState message="보유한 쿠폰이 없습니다." action={{ label: "쇼핑하러 가기", href: "/" }} />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {coupons.map((coupon) => (
                <li
                  key={coupon.id}
                  className={`flex flex-col gap-1 rounded-field border px-5 py-4 ${coupon.usable ? "border-ink" : "border-line text-muted"}`}
                >
                  <p className="text-[16px] font-bold">{couponBenefitText(coupon)}</p>
                  <p className="text-[14px]">{coupon.name}</p>
                  <p className="text-[13px] text-muted">
                    {coupon.minOrderAmount > 0 ? `${formatWon(coupon.minOrderAmount)}원 이상 구매 시 · ` : ""}
                    {coupon.validUntil ? `${kstDateTime(coupon.validUntil)}까지` : "기한 없음"}
                  </p>
                  <p className="text-[13px] font-bold">
                    {coupon.usable ? "사용 가능" : coupon.usedAt ? "사용 완료" : "기간 만료"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <NoticeBox
          title="쿠폰 이용안내"
          items={[
            "쿠폰은 주문서에서 주문 1건당 1장 사용할 수 있습니다.",
            "정률 쿠폰은 표시된 최대 할인금액까지 적용됩니다.",
            "결제 전 취소·결제 후 출고 전 취소 시 유효기간이 남은 쿠폰은 다시 사용할 수 있습니다.",
            "반품 시 사용한 쿠폰은 돌려드리지 않으며, 할인액은 반품 상품 금액 비율만큼 환불액에서 차감됩니다.",
          ]}
        />
      </MyPageShell>
    </>
  );
}
