import { parseCsv, toInt, type RowIssue } from "@/features/ingestion/order-csv";

/**
 * 재고 CSV — SKU · 수량 (· 상품명). 한 SKU 는 파일에 한 번만 나와야 한다.
 * 수량은 "증감"이 아니라 "현재 마스터 재고"로 덮어쓴다 (REQ003-02 1회 업로드 기준값).
 */
export type InventoryCsvRow = { line: number; sku: string; name: string; quantity: number };

export type InventoryCsvPreview = {
  rows: InventoryCsvRow[];
  issues: RowIssue[];
  missingColumns: string[];
};

const HEADERS = {
  sku: ["sku", "SKU", "품목코드"],
  quantity: ["quantity", "수량", "재고"],
  name: ["name", "상품명"],
};

export function previewInventoryCsv(text: string): InventoryCsvPreview {
  const [header = [], ...body] = parseCsv(text);
  const find = (names: string[]) => header.findIndex((h) => names.includes(h.trim()));
  const index = { sku: find(HEADERS.sku), quantity: find(HEADERS.quantity), name: find(HEADERS.name) };

  const missingColumns = [
    index.sku < 0 && "SKU",
    index.quantity < 0 && "수량",
  ].filter(Boolean) as string[];
  if (missingColumns.length > 0) return { rows: [], issues: [], missingColumns };

  const rows: InventoryCsvRow[] = [];
  const issues: RowIssue[] = [];
  const seen = new Map<string, number>();

  body.forEach((row, i) => {
    const line = i + 2;
    const sku = (row[index.sku] ?? "").trim();
    const rawQuantity = (row[index.quantity] ?? "").trim();
    const quantity = toInt(rawQuantity);
    const name = index.name >= 0 ? (row[index.name] ?? "").trim() : "";

    if (!sku) return issues.push({ line, message: "SKU 비어 있음" });
    if (quantity === undefined) return issues.push({ line, message: "수량은 0 이상 정수" });
    if (seen.has(sku)) return issues.push({ line, message: `${seen.get(sku)}행과 SKU 중복` });

    seen.set(sku, line);
    rows.push({ line, sku, name: name || sku, quantity });
  });

  return { rows, issues, missingColumns };
}
