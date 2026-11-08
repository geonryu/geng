import { createClient } from "@/lib/supabase/server";

export type IngestionJobRow = {
  id: string;
  channel: string | null;
  fileName: string;
  status: string;
  recordCount: number;
  insertedCount: number | null;
  updatedCount: number | null;
  error: string | null;
  createdAt: string;
};

/** 최근 업로드 작업 — 커밋 결과 확인 · 실패 사유 */
export async function listIngestionJobs(kind: "orders" | "inventory", limit = 20): Promise<IngestionJobRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ingestion_jobs")
    .select("id, channel, file_name, status, record_count, inserted_count, updated_count, error, created_at")
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((job) => ({
    id: job.id,
    channel: job.channel,
    fileName: job.file_name,
    status: job.status,
    recordCount: job.record_count,
    insertedCount: job.inserted_count,
    updatedCount: job.updated_count,
    error: job.error,
    createdAt: job.created_at,
  }));
}
