import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { requireAdmin } from "@/features/admin/auth";
import { JobList } from "@/features/ingestion/components/job-list";
import { listIngestionJobs } from "@/features/ingestion/queries";
import { retryInventorySync, retryScheduleChannel } from "@/features/inventory/actions";
import { listSyncRuns, type SyncRunRow } from "@/features/inventory/queries";
import { channelLabel } from "@/features/orders/channels";
import { listFailedScheduleRuns, type FailedScheduleRun } from "@/features/scheduling/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "연동 오류/재처리" };

/**
 * 연동 오류/재처리 (IA: ADM-CH-003 · REQ005-03 · REQ002-06).
 * 실패는 종류가 달라도 한 화면에 모은다 — 운영자가 "뭐가 안 됐지"를 한곳에서 본다.
 */
export default async function AdminChannelErrorsPage() {
  await requireAdmin("channels");
  const [schedules, syncs, jobs] = await Promise.all([
    listFailedScheduleRuns(),
    listSyncRuns({ failedOnly: true }),
    listIngestionJobs("orders", 50),
  ]);
  const failedJobs = jobs.filter((job) => job.status === "failed");
  const retry = buttonClass({ tone: "outline", size: "sm" });

  return (
    <>
      <AdminPageHeader
        section="채널"
        title="연동 오류/재처리"
        description="채널 반영에 실패한 건입니다. 사유를 확인하고 다시 보내세요. 설정·매핑 문제는 고친 뒤에 다시 보내야 성공합니다."
      />

      <Block title="예약 실행 실패" count={schedules.length}>
        <AdminTable<FailedScheduleRun>
          rows={schedules}
          rowKey={(run) => `${run.scheduleId}-${run.channel}`}
          empty="실패한 예약이 없습니다."
          columns={[
            { key: "at", label: "예약 시각", width: "160px", render: (run) => kstDateTime(run.runAt) },
            { key: "name", label: "대상", width: "1.4fr", render: (run) => run.targetName },
            { key: "channel", label: "채널", width: "100px", render: (run) => (run.channel ? channelLabel(run.channel) : "자사몰") },
            { key: "message", label: "사유", width: "2fr", render: (run) => <span title={run.message ?? ""} className="text-sale">{run.message}</span> },
            {
              key: "retry",
              label: "",
              width: "90px",
              align: "end",
              render: (run) =>
                run.channel ? (
                  <form action={retryScheduleChannel}>
                    <input type="hidden" name="scheduleId" value={run.scheduleId} />
                    <input type="hidden" name="channel" value={run.channel} />
                    <button type="submit" className={retry}>
                      다시 보내기
                    </button>
                  </form>
                ) : null,
            },
          ]}
        />
      </Block>

      <Block title="재고 반영 실패" count={syncs.length}>
        <AdminTable<SyncRunRow>
          rows={syncs}
          rowKey={(run) => String(run.id)}
          empty="실패한 재고 반영이 없습니다."
          columns={[
            { key: "at", label: "시각", width: "160px", render: (run) => kstDateTime(run.createdAt) },
            { key: "sku", label: "SKU", width: "1fr", render: (run) => run.sku },
            { key: "channel", label: "채널", width: "100px", render: (run) => channelLabel(run.channel) },
            { key: "qty", label: "수량", width: "70px", align: "end", render: (run) => run.quantity },
            { key: "message", label: "사유", width: "2fr", render: (run) => <span title={run.message ?? ""} className="text-sale">{run.message}</span> },
            {
              key: "retry",
              label: "",
              width: "90px",
              align: "end",
              render: (run) => (
                <form action={retryInventorySync}>
                  <input type="hidden" name="id" value={run.id} />
                  <button type="submit" className={retry}>
                    다시 보내기
                  </button>
                </form>
              ),
            },
          ]}
        />
      </Block>

      <Block title="주문 CSV 커밋 실패" count={failedJobs.length}>
        <JobList jobs={failedJobs} unit="주문" empty="실패한 커밋이 없습니다." />
      </Block>
    </>
  );
}

function Block({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[16px] font-bold text-ink">
        {title} <span className={count > 0 ? "text-sale" : "font-normal text-muted"}>{count}</span>
      </h2>
      {children}
    </section>
  );
}
