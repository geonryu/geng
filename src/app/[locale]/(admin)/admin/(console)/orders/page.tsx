import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { PageLinks } from "@/components/ui/page-links";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { OWN_CHANNEL, SALES_CHANNELS, channelLabel } from "@/features/orders/channels";
import { ORDERS_PAGE_SIZE, listOrderStatuses, listOrders, type OrderRow } from "@/features/orders/queries";
import { ORDER_STATUS_LABEL, isOrderStatus } from "@/features/orders/state";
import { localePath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "통합 주문" };

/**
 * 통합 주문 (IA: ADM-ORD-001). 자사몰 주문 + 외부 채널 사본을 한 목록에 보여준다.
 * 자사몰 주문은 상세에서 출고 진행·취소를 할 수 있고, 외부 채널 사본은 조회만 한다.
 * 필터는 GET 폼이라 URL 로 공유된다.
 */

function statusText(row: OrderRow) {
  return row.source === "own" && isOrderStatus(row.status) ? ORDER_STATUS_LABEL[row.status] : row.status;
}
export default async function AdminOrdersPage(props: PageProps<"/[locale]/admin/orders">) {
  await requireAdmin("orders");
  const sp = await props.searchParams;
  const value = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : "");
  const page = Math.max(1, Number(value("page")) || 1);

  const filters = { channel: value("channel"), status: value("status"), from: value("from"), to: value("to"), q: value("q") };
  const [{ rows, total, error }, statuses, basePath] = await Promise.all([
    listOrders({ ...filters, page }),
    listOrderStatuses(),
    localePath("/admin/orders"),
  ]);
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  return (
    <>
      <AdminPageHeader
        section="주문"
        title="통합 주문"
        description="자사몰 주문과 외부 채널 주문 사본입니다. 외부 채널 주문의 수정·취소·환불은 원본 채널 관리자에서 합니다."
        actions={
          <LocaleLink href="/admin/orders/import" className={buttonClass({ size: "sm" })}>
            CSV 업로드
          </LocaleLink>
        }
      />

      <FilterBar>
        <SelectField name="channel" defaultValue={filters.channel} className="max-w-[160px]" aria-label="채널">
          <option value="">전체 채널</option>
          <option value={OWN_CHANNEL.id}>{OWN_CHANNEL.label}</option>
          {SALES_CHANNELS.map((channel) => (
            <option key={channel.id} value={channel.id}>
              {channel.label}
            </option>
          ))}
        </SelectField>
        <SelectField name="status" defaultValue={filters.status} className="max-w-[160px]" aria-label="채널 주문상태">
          <option value="">전체 상태</option>
          {statuses.map((status) => (
            <option key={status}>{status}</option>
          ))}
        </SelectField>
        <BoxField name="from" type="date" defaultValue={filters.from} className="max-w-[160px]" aria-label="시작일" />
        <span className="text-muted">~</span>
        <BoxField name="to" type="date" defaultValue={filters.to} className="max-w-[160px]" aria-label="종료일" />
        <BoxField name="q" defaultValue={filters.q} placeholder="주문번호 · 주문자명" className="min-w-[200px] flex-1" aria-label="검색어" />
        <Button type="submit" size="md">
          조회
        </Button>
      </FilterBar>

      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-muted">
          {error ? <span className="text-sale">조회 실패: {error}</span> : <>총 <b className="text-ink">{formatWon(total)}</b>건</>}
        </p>
        <AdminTable<OrderRow>
          rows={rows}
          rowKey={(row) => row.id}
          rowHref={(row) => `${basePath}/${row.id}`}
          empty="조건에 맞는 주문이 없습니다."
          columns={[
            { key: "no", label: "주문번호", width: "1.4fr", render: (row) => row.externalOrderNo },
            { key: "channel", label: "채널", width: "100px", render: (row) => channelLabel(row.channel) },
            { key: "at", label: "주문일시", width: "160px", render: (row) => kstDateTime(row.orderedAt) },
            { key: "orderer", label: "주문자", width: "100px", render: (row) => row.ordererName ?? "-" },
            { key: "items", label: "상품", width: "2fr", render: (row) => row.itemSummary },
            { key: "status", label: "상태", width: "110px", render: (row) => <StatusBadge>{statusText(row)}</StatusBadge> },
            {
              key: "amount",
              label: "주문금액",
              width: "120px",
              align: "end",
              render: (row) => `${formatWon(row.totalAmount)}${row.currency === "KRW" ? "원" : ` ${row.currency}`}`,
            },
          ]}
        />
        <PageLinks basePath={basePath} params={params} page={page} pageCount={Math.ceil(total / ORDERS_PAGE_SIZE)} />
      </div>
    </>
  );
}
