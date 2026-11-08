"use client";

import { startTransition, useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FormField } from "@/components/ui/form-field";
import { KpiCard } from "@/components/ui/kpi-card";
import { NoticeBox } from "@/components/ui/notice-box";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { UploadDropzone } from "@/components/ui/upload-dropzone";
import { submitOrderImport, type ImportState } from "@/features/ingestion/actions";
import {
  ORDER_CSV_COLUMNS,
  previewOrderCsv,
  type OrderCsvPreview,
} from "@/features/ingestion/order-csv";
import { SALES_CHANNELS } from "@/features/orders/channels";
import { formatWonUnit } from "@/lib/utils/price";

const PREVIEW_LIMIT = 50;

/**
 * 주문 CSV 업로드 (IA: ADM-ORD-004) — 업로드 → 미리보기 → 확인 → 커밋.
 * 미리보기는 브라우저 안에서 바로 보여주고, 커밋 때 서버가 같은 검증을 다시 한 뒤
 * 행을 쌓아 Inngest 잡으로 업서트한다.
 */
export function OrderImport() {
  const [channel, setChannel] = useState<string>("bstage");
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<OrderCsvPreview>();
  const [state, action, pending] = useActionState<ImportState, FormData>(submitOrderImport, {});
  const [committedFile, setCommittedFile] = useState<File>();

  async function handleFile(next: File) {
    setFile(next);
    setPreview(previewOrderCsv(await next.text()));
  }

  function commit() {
    if (!file) return;
    const formData = new FormData();
    formData.set("channel", channel);
    formData.set("file", file);
    setCommittedFile(file);
    startTransition(() => action(formData));
  }

  const committed = state.jobId && committedFile === file;

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="flex flex-col gap-6">
          <FormField label="채널" required>
            <SelectField value={channel} onChange={(event) => setChannel(event.target.value)}>
              {SALES_CHANNELS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                  {item.mode === "api" ? " (API 연동 채널)" : ""}
                </option>
              ))}
            </SelectField>
          </FormField>
          <NoticeBox
            title="파일 형식"
            items={[
              "한 줄 = 주문 상품 1개. 같은 원본주문번호의 줄은 한 주문으로 묶습니다.",
              `필수 열: ${ORDER_CSV_COLUMNS.filter((c) => c.required).map((c) => c.label).join(", ")}`,
              "헤더는 한글 라벨 또는 영문 키(external_order_no 등) 모두 됩니다.",
              "멱등키는 채널 + 원본주문번호입니다. 같은 파일을 다시 올려도 주문이 늘지 않습니다.",
            ]}
          />
        </div>

        <UploadDropzone
          accept=".csv,text/csv"
          hint={file ? `선택된 파일: ${file.name}` : "CSV (UTF-8). XLSX 는 CSV 로 저장 후 올려 주세요."}
          onFile={handleFile}
        />
      </section>

      {preview && (
        <PreviewResult
          preview={preview}
          footer={
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
              {state.error && <p className="text-[13px] text-sale">{state.error}</p>}
              {committed && state.message && (
                <p className="text-[13px] text-ink">{state.message} 아래 최근 업로드에서 결과를 확인하세요.</p>
              )}
              <Button
                size="lg"
                disabled={pending || Boolean(committed) || preview.orders.length === 0 || preview.issues.length > 0}
                onClick={commit}
              >
                {pending ? "요청 중…" : `${preview.orders.length}건 커밋`}
              </Button>
            </div>
          }
        />
      )}
    </div>
  );
}

function PreviewResult({ preview, footer }: { preview: OrderCsvPreview; footer: React.ReactNode }) {
  if (preview.missingColumns.length > 0) {
    return (
      <p className="rounded-field border border-sale p-5 text-[14px] text-sale">
        필수 열이 없습니다: {preview.missingColumns.join(", ")}
      </p>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-[18px] font-bold text-ink">미리보기</h2>

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="주문" value={String(preview.orders.length)} unit="건" />
        <KpiCard label="주문 상품 줄" value={String(preview.itemRows)} unit="줄" />
        <KpiCard
          label="오류 행"
          value={String(preview.issues.length)}
          unit="행"
          supporting={preview.issues.length > 0 ? "오류를 고친 파일을 다시 올려 주세요" : undefined}
          attention={preview.issues.length > 0}
        />
      </div>

      {preview.issues.length > 0 && (
        <DataTable
          columns={[
            { key: "line", label: "행", width: 1 },
            { key: "message", label: "사유", width: 6, align: "start" },
          ]}
          rows={preview.issues.map((issue) => ({
            line: issue.line,
            message: issue.message,
          }))}
        />
      )}

      {preview.orders.length > 0 && (
        <DataTable
          columns={[
            { key: "no", label: "원본주문번호", width: 3 },
            { key: "at", label: "주문일시", width: 3 },
            { key: "orderer", label: "주문자", width: 2 },
            { key: "status", label: "채널 상태", width: 2 },
            { key: "items", label: "상품 줄", width: 1 },
            { key: "amount", label: "주문금액", width: 2 },
          ]}
          rows={preview.orders.slice(0, PREVIEW_LIMIT).map((order) => ({
            no: order.externalOrderNo,
            at: order.orderedAt,
            orderer: order.ordererName || "-",
            status: <StatusBadge>{order.status}</StatusBadge>,
            items: order.itemCount,
            amount: formatWonUnit(order.totalAmount),
          }))}
        />
      )}
      {preview.orders.length > PREVIEW_LIMIT && (
        <p className="text-[13px] text-muted">
          앞 {PREVIEW_LIMIT}건만 표시합니다. 나머지 {preview.orders.length - PREVIEW_LIMIT}건도 커밋에 포함됩니다.
        </p>
      )}

      {footer}
    </section>
  );
}
