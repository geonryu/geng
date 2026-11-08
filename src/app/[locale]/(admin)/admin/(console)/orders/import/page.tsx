import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { requireAdmin } from "@/features/admin/auth";
import { JobList } from "@/features/ingestion/components/job-list";
import { OrderImport } from "@/features/ingestion/components/order-import";
import { listIngestionJobs } from "@/features/ingestion/queries";

export const metadata: Metadata = { title: "주문 CSV 업로드" };

/** 주문 CSV 업로드 (IA: ADM-ORD-004 · REQ001-01 · REQ001-05) */
export default async function AdminOrderImportPage() {
  await requireAdmin("orders");
  const jobs = await listIngestionJobs("orders");

  return (
    <>
      <AdminPageHeader
        section="주문"
        title="주문 CSV 업로드"
        description="API 를 주지 않는 채널의 주문을 파일로 올립니다. 미리보기에서 오류 행을 확인한 뒤 커밋합니다."
      />
      <OrderImport />
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-ink">최근 업로드</h2>
          <LocaleLink href="/admin/orders/import" className={buttonClass({ tone: "outline", size: "sm" })}>
            새로고침
          </LocaleLink>
        </div>
        <JobList jobs={jobs} unit="주문" />
      </section>
    </>
  );
}
