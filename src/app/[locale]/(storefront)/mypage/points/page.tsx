import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { HistoryPanel } from "@/features/account/components/history-panel";
import { MyPageShell } from "@/features/account/components/mypage-shell";
import { getCurrentMember, getMemberSummary } from "@/features/account/queries";
import { POINT_KIND_LABEL, getPointEarnRate, listPointLedger } from "@/features/rewards/queries";
import { loginPath } from "@/i18n/server";
import { kstDate } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = {
  title: "나의 적립금 | Gen.G Online Store",
};

/** 나의 적립금 — Figma 최종화면 (node 277:6916). 원장(point_ledger) 기준 */
const COLUMNS = [
  { key: "date", label: "발생일자", width: 148 },
  { key: "detail", label: "상세내역", width: 198, align: "start" as const },
  { key: "earned", label: "적립금액", width: 130 },
  { key: "used", label: "사용금액", width: 130 },
  { key: "balance", label: "잔액", width: 130 },
  { key: "kind", label: "구분", width: 132 },
];

export default async function MyPagePointsPage() {
  const member = await getCurrentMember();
  if (!member) redirect(await loginPath("/mypage/points"));

  const [summary, ledger, earnRate] = await Promise.all([
    getMemberSummary(member.id),
    listPointLedger(member.id),
    getPointEarnRate(),
  ]);

  // 최신순 원장에서 각 시점의 잔액을 거꾸로 계산한다
  // 최신순 원장: i 번째 항목 직후 잔액 = 현재 잔액 − (그보다 최신 항목들의 합)
  const newerSums = ledger.map((_, index) => ledger.slice(0, index).reduce((sum, entry) => sum + entry.amount, 0));
  const rows = ledger.map((entry, index) => {
    const balanceAfter = summary.points - newerSums[index];
    return {
      date: kstDate(new Date(entry.createdAt)),
      detail: entry.reason,
      earned: entry.amount > 0 ? `${formatWon(entry.amount)}원` : "-",
      used: entry.amount < 0 ? `${formatWon(-entry.amount)}원` : "-",
      balance: `${formatWon(balanceAfter)}원`,
      kind: POINT_KIND_LABEL[entry.kind],
    };
  });

  const sumOf = (pick: (amount: number, kind: string) => boolean) =>
    ledger.filter((entry) => pick(entry.amount, entry.kind)).reduce((sum, entry) => sum + entry.amount, 0);

  const cells = [
    { label: "사용가능 적립금", value: `${formatWon(summary.points)}원` },
    { label: "누적 적립금", value: `${formatWon(sumOf((amount, kind) => kind === "earn" || (kind === "admin" && amount > 0)))}원` },
    { label: "사용한 적립금 (취소 복원 반영)", value: `${formatWon(-sumOf((_, kind) => kind === "use" || kind === "restore"))}원` },
    { label: "회수 · 차감된 적립금", value: `${formatWon(-sumOf((amount, kind) => kind === "revoke" || (kind === "admin" && amount < 0)))}원` },
  ];

  return (
    <>
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "마이페이지", href: "/mypage" },
          { label: "적립금" },
        ]}
      />

      <MyPageShell member={member} summary={summary} activeHref="/mypage/points">
        <div className="flex flex-col gap-2">
          <h1 className="text-[24px] font-bold text-ink">나의 적립금</h1>
          <p className="text-[14px] text-muted">
            {member.name}님이 사용가능한 적립금은{" "}
            <span className="font-bold text-ink">{formatWon(summary.points)}원</span> 입니다. 배송이 완료되면 결제금액의{" "}
            {earnRate}%가 적립됩니다.
          </p>
        </div>

        <dl className="grid gap-x-10 gap-y-[6px] rounded-field bg-surface-soft px-5 py-6 sm:grid-cols-2">
          {cells.map((item) => (
            <div key={item.label} className="flex justify-between text-[14px]">
              <dt className="text-ink">{item.label}</dt>
              <dd className="text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>

        <HistoryPanel title="적립금 내역" columns={COLUMNS} rows={rows} />
      </MyPageShell>
    </>
  );
}
