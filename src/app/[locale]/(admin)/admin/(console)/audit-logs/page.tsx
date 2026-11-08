import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { requireAdmin } from "@/features/admin/auth";
import { listAuditLogs } from "@/features/admin/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "변경 이력" };

const ACTION_LABEL: Record<string, string> = {
  "orders.import": "주문 CSV 커밋",
  "inventory.import": "재고 업로드",
  "inventory.retry": "재고 재전송",
  "schedule.create": "예약 등록",
  "schedule.cancel": "예약 취소",
  "schedule.retry": "예약 재전송",
  "admin.create": "관리자 추가",
  "admin.update": "관리자 변경",
};

type Log = Awaited<ReturnType<typeof listAuditLogs>>[number];

/** 변경 이력 (IA: ADM-LOG-001 · REQ002-05). 최근 100건. */
export default async function AdminAuditLogsPage() {
  await requireAdmin("settings");
  const logs = await listAuditLogs();

  return (
    <>
      <AdminPageHeader section="설정" title="변경 이력" description="누가 언제 무엇을 바꿨는지 기록합니다. 최근 100건을 보여줍니다." />
      <AdminTable<Log>
        rows={logs}
        rowKey={(log) => String(log.id)}
        empty="기록이 없습니다."
        columns={[
          { key: "at", label: "시각", width: "160px", render: (log) => kstDateTime(log.created_at) },
          { key: "actor", label: "작업자", width: "1.2fr", render: (log) => log.actor_email },
          { key: "action", label: "작업", width: "130px", render: (log) => ACTION_LABEL[log.action] ?? log.action },
          {
            key: "detail",
            label: "내용",
            width: "3fr",
            render: (log) => {
              const text = JSON.stringify(log.changes);
              return <span className="text-[13px] text-muted" title={text}>{text === "{}" ? log.target_id : text}</span>;
            },
          },
        ]}
      />
    </>
  );
}
