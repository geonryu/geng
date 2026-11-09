import { AdminTable } from "@/components/ui/admin-table";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import type { IngestionJobRow } from "@/features/ingestion/queries";
import { channelLabel } from "@/features/orders/channels";
import { kstDateTime } from "@/lib/utils/kst";

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  queued: { label: "대기", tone: "neutral" },
  committing: { label: "반영 중", tone: "active" },
  committed: { label: "완료", tone: "disabled" },
  failed: { label: "실패", tone: "attention" },
};

/** 최근 업로드 작업 — 커밋은 비동기라 결과를 여기서 확인한다. */
export function JobList({
  jobs,
  unit,
  empty = "아직 업로드한 파일이 없습니다.",
}: {
  jobs: IngestionJobRow[];
  unit: string;
  empty?: string;
}) {
  return (
    <AdminTable<IngestionJobRow>
      rows={jobs}
      rowKey={(job) => job.id}
      empty={empty}
      columns={[
        { key: "at", label: "올린 시각", width: "160px", render: (job) => kstDateTime(job.createdAt) },
        { key: "file", label: "파일", width: "1.4fr", render: (job) => job.fileName },
        { key: "channel", label: "채널", width: "100px", render: (job) => (job.channel ? channelLabel(job.channel) : "-") },
        { key: "count", label: unit, width: "80px", align: "end", render: (job) => job.recordCount },
        {
          key: "result",
          label: "신규 / 갱신",
          width: "110px",
          align: "end",
          render: (job) => (job.insertedCount === null ? "-" : `${job.insertedCount} / ${job.updatedCount}`),
        },
        {
          key: "status",
          label: "상태",
          width: "2fr",
          render: (job) => (
            <span className="flex min-w-0 items-center gap-2">
              <StatusBadge tone={STATUS[job.status]?.tone}>{STATUS[job.status]?.label ?? job.status}</StatusBadge>
              {job.error && (
                <span className="truncate text-[12px] text-sale" title={job.error}>
                  {job.error}
                </span>
              )}
            </span>
          ),
        },
      ]}
    />
  );
}
