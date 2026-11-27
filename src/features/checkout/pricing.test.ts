import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { FREE_SHIPPING_THRESHOLD, SHIPPING_FEE, shippingFeeFor } from "./pricing";

describe("shippingFeeFor", () => {
  it("무료배송 기준 직전까지 배송비를 받는다", () => {
    expect(shippingFeeFor(69_999)).toBe(3000);
  });

  it("기준 금액부터 무료", () => {
    expect(shippingFeeFor(70_000)).toBe(0);
    expect(shippingFeeFor(189_000)).toBe(0);
  });

  it("빈 주문은 배송비가 없다", () => {
    expect(shippingFeeFor(0)).toBe(0);
  });

  it("DB 함수 shipping_fee_for() 와 같은 값을 쓴다", () => {
    const sql = readFileSync(join(process.cwd(), "src/db/migrations/0011_orders.sql"), "utf8");
    const match = sql.match(/when items_amount >= (\d+) then 0 else (\d+) end/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(FREE_SHIPPING_THRESHOLD);
    expect(Number(match![2])).toBe(SHIPPING_FEE);
  });
});
