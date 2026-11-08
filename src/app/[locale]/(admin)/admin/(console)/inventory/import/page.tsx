import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { requireAdmin } from "@/features/admin/auth";
import { JobList } from "@/features/ingestion/components/job-list";
import { listIngestionJobs } from "@/features/ingestion/queries";
import { InventoryImport } from "@/features/inventory/components/inventory-import";

export const metadata: Metadata = { title: "재고 업로드" };

/** 재고 업로드 (IA: ADM-INV-002 · REQ003-02) */
export default async function AdminInventoryImportPage() {
  await requireAdmin("inventory");
  const jobs = await listIngestionJobs("inventory");

  return (
    <>
      <AdminPageHeader
        section="재고"
        title="재고 업로드"
        description="파일 한 번으로 마스터 재고를 바꾸고 연결된 채널에 반영합니다."
      />
      <InventoryImport />
      <section className="flex flex-col gap-3">
        <h2 className="text-[16px] font-bold text-ink">최근 업로드</h2>
        <JobList jobs={jobs} unit="SKU" />
      </section>
    </>
  );
}
