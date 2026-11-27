import Image from "next/image";

import { buttonClass } from "@/components/ui/button";
import { AdminTable } from "@/components/ui/admin-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { BoxField } from "@/components/ui/text-field";
import { PRODUCT_STATUS_LABEL, type AdminProductPick } from "@/features/content/admin-queries";
import { ActionButton, MoveButtons } from "@/features/content/components/admin/row-actions";
import { formatWonUnit } from "@/lib/utils/price";

type FormAction = (formData: FormData) => Promise<void>;

const VISIBLE = new Set(["display", "on_sale"]);

function Thumb({ src }: { src: string | null }) {
  return (
    <span className="relative size-9 shrink-0 overflow-hidden rounded-field border border-line bg-surface-soft">
      {src && <Image src={src} alt="" fill unoptimized sizes="36px" className="object-cover" />}
    </span>
  );
}

function StatusCell({ status }: { status: string }) {
  return (
    <StatusBadge tone={VISIBLE.has(status) ? "active" : "disabled"}>{PRODUCT_STATUS_LABEL[status] ?? status}</StatusBadge>
  );
}

/**
 * 순서 있는 상품 목록 + 이름 검색으로 추가 (서브 배너 · 진열 탭 공용).
 * 검색은 GET 폼(?q=)이라 서버에서 바로 결과를 그린다. owner 는 연결 대상의 hidden 값이다
 * (예: { bannerId } · { tabId }). preserve 는 검색할 때 유지할 쿼리스트링 값이다.
 */
export function ProductPicker({
  products,
  results,
  query,
  owner,
  preserve = {},
  onAdd,
  onRemove,
  onMove,
}: {
  products: AdminProductPick[];
  results: AdminProductPick[];
  query: string;
  owner: Record<string, string>;
  preserve?: Record<string, string>;
  onAdd: FormAction;
  onRemove: FormAction;
  onMove: FormAction;
}) {
  const linked = new Set(products.map((p) => p.id));
  const hiddenCount = products.filter((p) => !VISIBLE.has(p.status)).length;

  return (
    <div className="flex flex-col gap-4">
      <AdminTable<AdminProductPick>
        rows={products}
        rowKey={(row) => row.id}
        empty="연결된 상품이 없습니다. 아래에서 검색해 추가하세요."
        columns={[
          { key: "order", label: "순서", width: "56px", render: (row) => products.indexOf(row) + 1 },
          {
            key: "name",
            label: "상품",
            width: "minmax(0,1fr)",
            render: (row) => (
              <span className="flex min-w-0 items-center gap-3">
                <Thumb src={row.thumbnailSrc} />
                <span className="truncate">{row.name}</span>
              </span>
            ),
          },
          { key: "price", label: "판매가", width: "110px", align: "end", render: (row) => formatWonUnit(row.price) },
          { key: "status", label: "상태", width: "96px", render: (row) => <StatusCell status={row.status} /> },
          {
            key: "actions",
            label: "",
            width: "150px",
            align: "end",
            render: (row) => {
              const index = products.indexOf(row);
              const hidden = { ...owner, productId: row.id };
              return (
                <span className="flex items-center gap-2">
                  <MoveButtons action={onMove} hidden={hidden} first={index === 0} last={index === products.length - 1} />
                  <ActionButton action={onRemove} hidden={hidden} label="빼기" />
                </span>
              );
            },
          },
        ]}
      />
      {hiddenCount > 0 && (
        <p className="text-[12px] text-muted">
          진열 · 판매 중이 아닌 상품 {hiddenCount}개는 스토어에 보이지 않습니다. 상태가 바뀌면 자동으로 나타납니다.
        </p>
      )}

      <div className="flex flex-col gap-3 rounded-field border border-line p-4">
        <form className="flex gap-2">
          {Object.entries(preserve).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <BoxField name="q" defaultValue={query} placeholder="상품명으로 검색" className="max-w-[360px]" />
          <button type="submit" className={buttonClass({ tone: "outline-strong", size: "md" })}>
            검색
          </button>
        </form>

        {query && results.length === 0 && <p className="text-[13px] text-muted">‘{query}’ 상품이 없습니다.</p>}
        {results.length > 0 && (
          <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
            {results.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-4 py-2 text-[14px] text-ink">
                <Thumb src={row.thumbnailSrc} />
                <span className="min-w-0 flex-1 truncate">{row.name}</span>
                <span className="text-[13px] text-muted">{formatWonUnit(row.price)}</span>
                <StatusCell status={row.status} />
                {linked.has(row.id) ? (
                  <span className="w-[52px] text-center text-[12px] text-muted">추가됨</span>
                ) : (
                  <ActionButton action={onAdd} hidden={{ ...owner, productId: row.id }} label="추가" tone="outline-strong" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
