import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { PageLinks } from "@/components/ui/page-links";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { INVENTORY_PAGE_SIZE, listInventory, type InventoryRow } from "@/features/inventory/queries";
import { SALES_CHANNELS, channelLabel } from "@/features/orders/channels";
import { localePath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "마스터 재고" };

/** 마스터 재고 (IA: ADM-INV-001). 수량을 바꾸려면 재고 업로드를 쓴다 — 기록이 남는다. */
export default async function AdminInventoryPage(props: PageProps<"/[locale]/admin/inventory">) {
  await requireAdmin("inventory");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const low = sp.low === "1";
  const page = Math.max(1, Number(sp.page) || 1);

  const [{ rows, total, error }, basePath] = await Promise.all([listInventory({ q, low, page }), localePath("/admin/inventory")]);
  const csvChannels = SALES_CHANNELS.filter((channel) => channel.mode === "csv");

  return (
    <>
      <AdminPageHeader
        section="재고"
        title="마스터 재고"
        description="모든 채널에 보내는 기준 재고입니다. 바꾸려면 재고 업로드를 쓰세요."
        actions={
          <LocaleLink href="/admin/inventory/import" className={buttonClass({ size: "sm" })}>
            재고 업로드
          </LocaleLink>
        }
      />

      <FilterBar>
        <BoxField name="q" defaultValue={q} placeholder="SKU · 상품명" className="min-w-[220px] flex-1" aria-label="검색어" />
        <label className="flex items-center gap-2 text-[14px] text-ink">
          <input type="checkbox" name="low" value="1" defaultChecked={low} className="size-4 accent-ink" />
          재고 부족만
        </label>
        <Button type="submit" size="md">
          조회
        </Button>
      </FilterBar>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-muted">
            {error ? <span className="text-sale">조회 실패: {error}</span> : <>총 <b className="text-ink">{formatWon(total)}</b>개 SKU</>}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            CSV 채널용 내보내기:
            {csvChannels.map((channel) => (
              <a
                key={channel.id}
                href={`${basePath}/export?channel=${channel.id}`}
                className={buttonClass({ tone: "outline", size: "sm" })}
              >
                {channel.label}
              </a>
            ))}
          </div>
        </div>

        <AdminTable<InventoryRow>
          rows={rows}
          rowKey={(row) => row.sku}
          empty={low ? "재고 부족 SKU 가 없습니다." : "등록된 재고가 없습니다. 재고 업로드로 시작하세요."}
          columns={[
            { key: "sku", label: "SKU", width: "1fr", render: (row) => row.sku },
            { key: "name", label: "상품명", width: "2fr", render: (row) => row.name },
            {
              key: "qty",
              label: "재고",
              width: "120px",
              align: "end",
              render: (row) =>
                row.quantity <= row.lowStockThreshold ? (
                  <span className="flex items-center gap-2">
                    <StatusBadge tone="attention">{row.quantity === 0 ? "품절" : "부족"}</StatusBadge>
                    <b>{formatWon(row.quantity)}</b>
                  </span>
                ) : (
                  formatWon(row.quantity)
                ),
            },
            {
              key: "channels",
              label: "연결된 채널",
              width: "1.4fr",
              render: (row) => (row.channels.length ? row.channels.map(channelLabel).join(" · ") : <span className="text-muted">매핑 없음</span>),
            },
            { key: "updated", label: "수정", width: "160px", render: (row) => kstDateTime(row.updatedAt) },
          ]}
        />
        {!low && <PageLinks basePath={basePath} params={q ? { q } : {}} page={page} pageCount={Math.ceil(total / INVENTORY_PAGE_SIZE)} />}
      </div>
    </>
  );
}
