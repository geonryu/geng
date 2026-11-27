import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/ui/filter-bar";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { requireAdmin } from "@/features/admin/auth";
import { PointAdjustForm } from "@/features/promotions/components/point-adjust-form";
import {
  LEDGER_LIMIT,
  POINT_KIND_LABEL,
  getMember,
  listLedger,
  pointBalance,
  searchMembers,
  type LedgerRow,
  type MemberHit,
} from "@/features/promotions/queries";
import { localePath } from "@/i18n/server";
import { kstDateTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "적립금" };

const signed = (amount: number) => `${amount > 0 ? "+" : "−"}${formatWon(Math.abs(amount))}원`;

/**
 * 적립금 (IA: ADM-PRM-002). 회원을 찾아 잔액(원장 합계) · 내역을 보고 관리자 조정을 한다.
 * 원장은 추가만 된다 — 잘못 조정했으면 반대 금액으로 한 줄 더 추가한다.
 */
export default async function AdminPointsPage(props: PageProps<"/[locale]/admin/points">) {
  await requireAdmin("promotions");
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const memberId = typeof sp.member === "string" && /^[0-9a-f-]{36}$/.test(sp.member) ? sp.member : "";

  const [hits, member, basePath] = await Promise.all([
    q ? searchMembers(q) : Promise.resolve([] as MemberHit[]),
    memberId ? getMember(memberId) : Promise.resolve(null),
    localePath("/admin/points"),
  ]);

  let balance: number | null = null;
  let balanceError: string | null = null;
  let ledger: LedgerRow[] = [];
  if (member) {
    try {
      [balance, ledger] = await Promise.all([pointBalance(member.id), listLedger(member.id)]);
    } catch (error) {
      balanceError = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <>
      <AdminPageHeader
        section="프로모션"
        title="적립금"
        description="구매적립은 배송완료 시, 사용·복원은 주문·취소·반품 시 자동으로 기록됩니다. 여기서는 관리자 조정만 합니다."
      />

      <FilterBar>
        <BoxField name="q" defaultValue={q} placeholder="회원 아이디 · 이름 (2자 이상)" className="min-w-[240px] flex-1" aria-label="회원 검색" />
        <Button type="submit" size="md">
          검색
        </Button>
      </FilterBar>

      {q && (
        <AdminTable<MemberHit>
          rows={hits}
          rowKey={(row) => row.id}
          rowHref={(row) => `${basePath}?${new URLSearchParams({ q, member: row.id }).toString()}`}
          empty={q.length < 2 ? "2자 이상 입력해주세요." : "검색 결과가 없습니다."}
          columns={[
            { key: "login", label: "아이디", width: "1fr", render: (row) => row.login_id },
            { key: "name", label: "이름", width: "1fr", render: (row) => row.name },
            { key: "email", label: "이메일", width: "1.5fr", render: (row) => row.email },
            {
              key: "selected",
              label: "",
              width: "80px",
              render: (row) => (row.id === member?.id ? <StatusBadge tone="active">선택됨</StatusBadge> : null),
            },
          ]}
        />
      )}

      {memberId && !member && <p className="text-[14px] text-sale">회원을 찾을 수 없습니다.</p>}

      {member && (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-field border border-line bg-line md:grid-cols-4">
            {[
              ["회원", `${member.name} (${member.login_id})`],
              ["이메일", member.email],
              [
                "적립금 잔액",
                balanceError ? <span key="e" className="text-sale">조회 실패: {balanceError}</span> : <b key="b">{formatWon(balance ?? 0)}원</b>,
              ],
              ["내역", `최근 ${LEDGER_LIMIT}건까지 표시`],
            ].map(([key, value]) => (
              <div key={String(key)} className="flex flex-col gap-1 bg-white px-5 py-4">
                <dt className="text-[12px] text-muted">{key}</dt>
                <dd className="text-[14px] text-ink">{value}</dd>
              </div>
            ))}
          </dl>

          <section className="flex flex-col gap-3">
            <h2 className="text-[16px] font-bold text-ink">관리자 조정</h2>
            <PointAdjustForm memberId={member.id} />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-[16px] font-bold text-ink">적립금 내역</h2>
            <AdminTable<LedgerRow>
              rows={ledger}
              rowKey={(row) => String(row.id)}
              empty="적립금 내역이 없습니다."
              columns={[
                { key: "at", label: "일시", width: "160px", render: (row) => kstDateTime(row.created_at) },
                { key: "kind", label: "구분", width: "110px", render: (row) => <StatusBadge>{POINT_KIND_LABEL[row.kind] ?? row.kind}</StatusBadge> },
                {
                  key: "amount",
                  label: "금액",
                  width: "120px",
                  align: "end",
                  render: (row) => <span className={row.amount < 0 ? "text-sale" : undefined}>{signed(row.amount)}</span>,
                },
                { key: "reason", label: "사유", width: "2fr", render: (row) => row.reason },
                {
                  key: "order",
                  label: "주문",
                  width: "1.2fr",
                  render: (row) =>
                    row.order ? (
                      <LocaleLink href={`/admin/orders/${row.order.id}`} className="underline underline-offset-2">
                        {row.order.order_no}
                      </LocaleLink>
                    ) : (
                      "-"
                    ),
                },
              ]}
            />
          </section>
        </>
      )}
    </>
  );
}
