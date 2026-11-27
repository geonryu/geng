import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ORDER_STATUSES, ORDER_TRANSITIONS, canTransition, isMemberCancelable } from "./state";

/** transition_order() 의 case 표를 읽어 TS 미러와 비교한다 — 둘 중 하나만 바뀌는 사고를 막는다. */
function sqlTransitions(): Record<string, string[]> {
  const sql = readFileSync(join(process.cwd(), "src/db/migrations/0011_orders.sql"), "utf8");
  const table: Record<string, string[]> = {};
  for (const match of sql.matchAll(/when '(\w+)'\s+then p_to in \(([^)]*)\)/g)) {
    table[match[1]] = [...match[2].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  }
  return table;
}

describe("주문 상태 전이표", () => {
  it("SQL transition_order() 와 TS 미러가 같다", () => {
    const sql = sqlTransitions();
    for (const status of ORDER_STATUSES) {
      expect([...(sql[status] ?? [])].sort(), status).toEqual([...ORDER_TRANSITIONS[status]].sort());
    }
  });

  it("SQL enum 과 TS 상태 목록이 같다", () => {
    const sql = readFileSync(join(process.cwd(), "src/db/migrations/0011_orders.sql"), "utf8");
    const block = sql.match(/create type order_status as enum \(([\s\S]*?)\);/)![1];
    const values = [...block.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(values).toEqual([...ORDER_STATUSES]);
  });

  it("허용 전이", () => {
    expect(canTransition("pending_payment", "paid")).toBe(true);
    expect(canTransition("pending_payment", "awaiting_deposit")).toBe(true);
    expect(canTransition("awaiting_deposit", "paid")).toBe(true);
    expect(canTransition("paid", "canceled")).toBe(true);
    expect(canTransition("paid", "preparing")).toBe(true);
  });

  it("거부 전이 — 단계 건너뛰기 · 종료 상태에서 되살리기", () => {
    expect(canTransition("paid", "delivered")).toBe(false);
    expect(canTransition("pending_payment", "canceled")).toBe(false);
    expect(canTransition("canceled", "paid")).toBe(false);
    expect(canTransition("expired", "paid")).toBe(false);
    expect(canTransition("preparing", "canceled")).toBe(false);
  });

  it("회원 취소는 출고 준비 전까지만", () => {
    expect(isMemberCancelable("paid")).toBe(true);
    expect(isMemberCancelable("awaiting_deposit")).toBe(true);
    expect(isMemberCancelable("preparing")).toBe(false);
    expect(isMemberCancelable("shipped")).toBe(false);
  });
});
