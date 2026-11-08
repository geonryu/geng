/**
 * 주문 CSV 파싱·검증 — 커밋 전 미리보기 단계 (AGENTS.md §6).
 * 순수 함수만 둔다. DB 비교(신규/갱신 판정)와 커밋은 서버 쪽 작업이다.
 *
 * 한 줄 = 주문 상품 1개. 같은 원본주문번호의 줄은 한 주문으로 묶고,
 * 주문 단위 값(일시·상태·금액)이 줄마다 다르면 충돌로 본다.
 * 멱등키 = 채널ID + 원본주문번호 → 같은 파일을 다시 올려도 주문 수는 그대로다.
 */
export const ORDER_CSV_COLUMNS = [
  { key: "external_order_no", label: "원본주문번호", required: true },
  { key: "ordered_at", label: "주문일시", required: true },
  { key: "status", label: "채널 주문상태", required: true },
  { key: "total_amount", label: "주문금액", required: true },
  { key: "orderer_name", label: "주문자명", required: false },
  { key: "product_name", label: "상품명", required: true },
  { key: "option_label", label: "옵션", required: false },
  { key: "quantity", label: "수량", required: true },
  { key: "unit_amount", label: "판매가", required: true },
] as const;

type ColumnKey = (typeof ORDER_CSV_COLUMNS)[number]["key"];

export type RowIssue = { line: number; message: string };

export type OrderPreview = {
  externalOrderNo: string;
  orderedAt: string;
  status: string;
  totalAmount: number;
  ordererName: string;
  itemCount: number;
  lines: number[];
};

/** 커밋 단계로 넘기는 정규화된 한 줄 (ingestion_job_rows.payload) */
export type OrderCsvRow = {
  line: number;
  externalOrderNo: string;
  orderedAt: string;
  status: string;
  totalAmount: number;
  ordererName: string;
  productName: string;
  optionLabel: string;
  quantity: number;
  unitAmount: number;
};

export type OrderCsvPreview = {
  orders: OrderPreview[];
  rows: OrderCsvRow[];
  itemRows: number;
  issues: RowIssue[];
  missingColumns: string[];
};

/** RFC 4180 수준의 CSV 파서 (따옴표 안 쉼표·줄바꿈·"" 이스케이프) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

/** 헤더는 영문 키 또는 한글 라벨 둘 다 받는다. */
function resolveHeader(header: string): ColumnKey | undefined {
  const name = header.trim();
  return ORDER_CSV_COLUMNS.find((c) => c.key === name || c.label === name)?.key;
}

export function toInt(value: string) {
  const n = Number(value.replace(/[,\s원]/g, ""));
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

export function previewOrderCsv(text: string): OrderCsvPreview {
  const [header = [], ...body] = parseCsv(text);
  const index = new Map<ColumnKey, number>();
  header.forEach((h, i) => {
    const key = resolveHeader(h);
    if (key) index.set(key, i);
  });

  const missingColumns = ORDER_CSV_COLUMNS.filter(
    (c) => c.required && !index.has(c.key),
  ).map((c) => c.label);
  if (missingColumns.length > 0) {
    return { orders: [], rows: [], itemRows: 0, issues: [], missingColumns };
  }

  const get = (row: string[], key: ColumnKey) => (row[index.get(key) ?? -1] ?? "").trim();
  const orders = new Map<string, OrderPreview>();
  const issues: RowIssue[] = [];
  const rows: OrderCsvRow[] = [];
  let itemRows = 0;

  body.forEach((row, i) => {
    const line = i + 2; // 헤더가 1행
    const problems: string[] = [];

    for (const column of ORDER_CSV_COLUMNS) {
      if (column.required && !get(row, column.key)) problems.push(`${column.label} 비어 있음`);
    }
    const orderedAt = get(row, "ordered_at");
    if (orderedAt && Number.isNaN(Date.parse(orderedAt))) problems.push("주문일시 형식 오류");
    const totalAmount = toInt(get(row, "total_amount"));
    if (get(row, "total_amount") && totalAmount === undefined) problems.push("주문금액은 0 이상 정수");
    const quantity = toInt(get(row, "quantity"));
    if (get(row, "quantity") && !quantity) problems.push("수량은 1 이상 정수");
    if (get(row, "unit_amount") && toInt(get(row, "unit_amount")) === undefined) {
      problems.push("판매가는 0 이상 정수");
    }

    if (problems.length > 0) {
      issues.push({ line, message: problems.join(", ") });
      return;
    }

    const key = get(row, "external_order_no");
    const status = get(row, "status");
    const existing = orders.get(key);
    if (existing) {
      if (existing.orderedAt !== orderedAt || existing.status !== status || existing.totalAmount !== totalAmount) {
        issues.push({
          line,
          message: `${existing.lines[0]}행과 같은 주문번호인데 주문일시·상태·금액이 다름`,
        });
        return;
      }
      existing.itemCount += 1;
      existing.lines.push(line);
    } else {
      orders.set(key, {
        externalOrderNo: key,
        orderedAt,
        status,
        totalAmount: totalAmount ?? 0,
        ordererName: get(row, "orderer_name"),
        itemCount: 1,
        lines: [line],
      });
    }
    rows.push({
      line,
      externalOrderNo: key,
      orderedAt,
      status,
      totalAmount: totalAmount ?? 0,
      ordererName: get(row, "orderer_name"),
      productName: get(row, "product_name"),
      optionLabel: get(row, "option_label"),
      quantity: quantity ?? 1,
      unitAmount: toInt(get(row, "unit_amount")) ?? 0,
    });
    itemRows += 1;
  });

  return { orders: [...orders.values()], rows, itemRows, issues, missingColumns };
}
