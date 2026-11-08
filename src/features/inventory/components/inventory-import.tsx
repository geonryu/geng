"use client";

import { startTransition, useActionState, useState } from "react";

import { AdminTable } from "@/components/ui/admin-table";
import { Button } from "@/components/ui/button";
import { NoticeBox } from "@/components/ui/notice-box";
import { UploadDropzone } from "@/components/ui/upload-dropzone";
import {
  previewInventoryImport,
  submitInventoryImport,
  type ImportState,
  type InventoryDiffRow,
  type InventoryPreviewState,
} from "@/features/ingestion/actions";
import { formatWon } from "@/lib/utils/price";

/**
 * 재고 업로드 (IA: ADM-INV-002 · REQ003-02). 파일 하나로 마스터 재고를 바꾸고,
 * 커밋하면 API 채널(카페24)에는 자동 push, CSV 채널은 내보내기 파일로 넘긴다.
 * 미리보기는 현재 마스터 재고와 비교한 "바뀌는 SKU" 만 보여준다.
 */
export function InventoryImport() {
  const [file, setFile] = useState<File>();
  const [preview, previewAction, previewing] = useActionState<InventoryPreviewState, FormData>(previewInventoryImport, {});
  const [result, commitAction, committing] = useActionState<ImportState, FormData>(submitInventoryImport, {});
  const [committedFile, setCommittedFile] = useState<File>();

  const send = (action: (formData: FormData) => void, next: File) => {
    const formData = new FormData();
    formData.set("file", next);
    startTransition(() => action(formData));
  };

  const changed = preview.changed ?? [];
  const done = Boolean(result.jobId) && committedFile === file;

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <NoticeBox
          title="파일 형식"
          items={[
            "필수 열: SKU, 수량. 상품명은 선택입니다.",
            "수량은 증감이 아니라 지금의 실제 재고입니다. 그대로 덮어씁니다.",
            "한 파일에 같은 SKU 가 두 번 나오면 오류입니다.",
            "주문 시점의 재고 차감은 각 채널이 합니다. 여기는 기준값을 보내는 곳입니다.",
          ]}
        />
        <UploadDropzone
          accept=".csv,text/csv"
          hint={file ? `선택된 파일: ${file.name}` : "CSV (UTF-8)"}
          onFile={(next) => {
            setFile(next);
            send(previewAction, next);
          }}
        />
      </section>

      {previewing && <p className="text-[14px] text-muted">현재 재고와 비교하는 중…</p>}
      {preview.error && <p className="text-[14px] text-sale">{preview.error}</p>}

      {preview.issues && preview.issues.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-sale">오류 {preview.issues.length}행 — 고친 파일을 다시 올려 주세요</h2>
          <AdminTable
            rows={preview.issues}
            rowKey={(issue) => String(issue.line)}
            columns={[
              { key: "line", label: "행", width: "80px", render: (issue) => issue.line },
              { key: "message", label: "사유", render: (issue) => issue.message },
            ]}
          />
        </section>
      )}

      {preview.changed && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">
            바뀌는 SKU {formatWon(changed.length)}개
            <span className="ml-2 text-[13px] font-normal text-muted">변화 없음 {formatWon(preview.unchanged ?? 0)}개</span>
          </h2>
          <AdminTable<InventoryDiffRow>
            rows={changed.slice(0, 200)}
            rowKey={(row) => row.sku}
            empty="현재 재고와 같습니다. 반영할 내용이 없습니다."
            columns={[
              { key: "sku", label: "SKU", width: "1fr", render: (row) => row.sku },
              { key: "name", label: "상품명", width: "2fr", render: (row) => row.name },
              { key: "before", label: "현재", width: "90px", align: "end", render: (row) => (row.before === null ? "신규" : formatWon(row.before)) },
              { key: "after", label: "변경 후", width: "90px", align: "end", render: (row) => <b>{formatWon(row.after)}</b> },
              {
                key: "diff",
                label: "차이",
                width: "90px",
                align: "end",
                render: (row) => {
                  const diff = row.after - (row.before ?? 0);
                  return <span className={diff < 0 ? "text-sale" : "text-ink"}>{diff > 0 ? `+${diff}` : diff}</span>;
                },
              },
            ]}
          />
          {changed.length > 200 && <p className="text-[13px] text-muted">앞 200개만 표시합니다. 커밋에는 전부 포함됩니다.</p>}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
            {result.error && <p className="text-[13px] text-sale">{result.error}</p>}
            {done && result.message && <p className="text-[13px] text-ink">{result.message}</p>}
            <Button
              size="lg"
              disabled={committing || done || changed.length === 0 || !file}
              onClick={() => {
                if (!file) return;
                setCommittedFile(file);
                send(commitAction, file);
              }}
            >
              {committing ? "요청 중…" : `${formatWon(changed.length)}개 반영`}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
