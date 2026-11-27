import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { NoticeBox } from "@/components/ui/notice-box";
import { requireAdmin } from "@/features/admin/auth";
import { ShopSettingsForm } from "@/features/promotions/components/shop-settings-form";
import { getShopSettings } from "@/features/promotions/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "쇼핑몰 설정" };

/** 쇼핑몰 설정 (IA: ADM-CONF-001) — 적립률 · 최소 결제금액 · 반품/교환 배송비. */
export default async function AdminShopSettingsPage() {
  await requireAdmin("settings");
  const settings = await getShopSettings();

  return (
    <>
      <AdminPageHeader
        section="설정"
        title="쇼핑몰 설정"
        description={settings ? `마지막 변경 ${kstDateTime(settings.updated_at)}` : undefined}
      />
      {settings ? (
        <ShopSettingsForm settings={settings} />
      ) : (
        <p className="rounded-field border border-sale px-5 py-4 text-[14px] text-sale">
          설정 행을 읽지 못했습니다. 0014_rewards 마이그레이션이 적용됐는지 확인해주세요.
        </p>
      )}
      <NoticeBox
        title="적용 시점"
        items={[
          "구매 적립률은 저장 이후 배송완료되는 주문부터 적용됩니다.",
          "최소 결제금액은 적립금으로 전액 결제하지 못하게 남겨 두는 금액입니다 (토스 결제 최소 100원).",
          "반품배송비는 단순변심 반품 환불 견적에서 차감됩니다. 무료배송 조건이 깨지면 최초 배송비도 함께 차감됩니다.",
        ]}
      />
    </>
  );
}
