import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { PageLinks } from "@/components/ui/page-links";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import {
  CLAIM_REASON_LABEL,
  CLAIM_STATUSES,
  CLAIM_STATUS_LABEL,
  CLAIM_TYPE_LABEL,
  claimStatusLabel,
  claimStatusTone,
  isClaimStatus,
} from "@/features/claims/labels";
import { CLAIMS_PAGE_SIZE, listClaims, type ClaimRow } from "@/features/claims/queries";
import { localePath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "교환/반품" };

/**
 * 교환/반품 목록 (IA: ADM-CLM-001). 자사몰 주문의 클레임만 다룬다 — 외부 채널 클레임은 원본 채널 관리자에서.
 * 상태 필터가 없으면 처리할 건(접수·승인·회수완료)이 먼저 나온다.
 */
export default async function AdminClaimsPage(props: PageProps<"/[locale]/admin/claims">) {
  await requireAdmin("orders");
  const sp = await props.searchParams;
  const status = typeof sp.status === "string" && isClaimStatus(sp.status) ? sp.status : "";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : "") || 1);

  const [{ rows, total, openCount, error }, basePath] = await Promise.all([listClaims({ status, page }), localePath("/admin/claims")]);

  return (
    <>
      <AdminPageHeader
        section="주문"
        title="교환/반품"
        description="자사몰 주문의 교환·반품 신청입니다. 반품 환불은 회수 확인 후 상세에서 실행합니다."
      />

      <FilterBar>
        <SelectField name="status" defaultValue={status} className="max-w-[200px]" aria-label="상태">
          <option value="">전체 (처리할 건 먼저)</option>
          {CLAIM_STATUSES.map((value) => (
            <option key={value} value={value}>
              {CLAIM_STATUS_LABEL[value]}
            </option>
          ))}
        </SelectField>
        <Button type="submit" size="md">
          조회
        </Button>
      </FilterBar>

      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-muted">
          {error ? (
            <span className="text-sale">조회 실패: {error}</span>
          ) : status ? (
            <>
              총 <b className="text-ink">{formatWon(total)}</b>건
            </>
          ) : (
            <>
              {page === 1 && (
                <>
                  처리할 건 <b className="text-ink">{formatWon(openCount)}</b>건 ·{" "}
                </>
              )}
              완료·거절 <b className="text-ink">{formatWon(total)}</b>건
            </>
          )}
        </p>
        <AdminTable<ClaimRow>
          rows={rows}
          rowKey={(row) => row.id}
          rowHref={(row) => `${basePath}/${row.id}`}
          empty="교환/반품 신청이 없습니다."
          columns={[
            { key: "at", label: "접수일시", width: "160px", render: (row) => kstDateTime(row.createdAt) },
            {
              key: "order",
              label: "주문번호",
              width: "1.2fr",
              render: (row) => (
                <LocaleLink href={`/admin/orders/${row.orderId}`} className="underline underline-offset-2">
                  {row.orderNo}
                </LocaleLink>
              ),
            },
            { key: "member", label: "회원", width: "1fr", render: (row) => row.memberLabel },
            { key: "type", label: "유형", width: "70px", render: (row) => CLAIM_TYPE_LABEL[row.claimType] ?? row.claimType },
            { key: "reason", label: "사유", width: "90px", render: (row) => CLAIM_REASON_LABEL[row.reasonType] ?? row.reasonType },
            { key: "items", label: "상품", width: "2fr", render: (row) => row.itemSummary },
            {
              key: "status",
              label: "상태",
              width: "100px",
              render: (row) => <StatusBadge tone={claimStatusTone(row.status)}>{claimStatusLabel(row.status)}</StatusBadge>,
            },
          ]}
        />
        <PageLinks
          basePath={basePath}
          params={status ? { status } : {}}
          page={page}
          pageCount={Math.ceil(total / CLAIMS_PAGE_SIZE)}
        />
      </div>
    </>
  );
}
