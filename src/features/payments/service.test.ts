import { beforeEach, describe, expect, it, vi } from "vitest";

import { canTransition, type OrderStatus } from "@/features/orders/state";
import type { TossPayment } from "@/lib/integrations/pg/toss/client";

// ── 토스 어댑터 mock ──────────────────────────────────────────────────────────
const toss = vi.hoisted(() => ({
  confirmPayment: vi.fn(),
  getPayment: vi.fn(),
  getPaymentByOrderId: vi.fn(),
  cancelPayment: vi.fn(),
}));

vi.mock("@/lib/integrations/pg/toss/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/integrations/pg/toss/client")>();
  return { ...actual, ...toss };
});

// ── 가짜 DB (service.ts 가 쓰는 체인만) ───────────────────────────────────────
type Row = Record<string, unknown>;

class FakeDb {
  tables: Record<string, Row[]> = { orders: [], payments: [] };
  rpcCalls: { to: string; actor: string }[] = [];

  from(table: string) {
    return new Query(this, table);
  }

  async rpc(name: string, args: Record<string, unknown>) {
    if (name !== "transition_order") throw new Error(`unexpected rpc ${name}`);
    const order = this.tables.orders.find((row) => row.id === args.p_order_id);
    if (!order) return { data: null, error: { message: "order_not_found" } };
    const from = order.status as OrderStatus;
    const to = args.p_to as OrderStatus;
    if (from === to) return { data: false, error: null };
    if (!canTransition(from, to)) return { data: null, error: { message: `transition_not_allowed: ${from} -> ${to}` } };
    order.status = to;
    this.rpcCalls.push({ to, actor: String(args.p_actor) });
    return { data: true, error: null };
  }
}

class Query {
  private filters: ((row: Row) => boolean)[] = [];
  private patch: Row | null = null;
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  not(column: string) {
    this.filters.push((row) => row[column] !== null && row[column] !== undefined);
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  update(patch: Row) {
    this.patch = patch;
    return this;
  }
  async upsert(row: Row) {
    const rows = this.db.tables[this.table];
    const existing = rows.find((item) => item.payment_key === row.payment_key);
    if (existing) Object.assign(existing, row);
    else rows.push({ created_at: new Date().toISOString(), ...row });
    return { error: null };
  }
  private rows() {
    return this.db.tables[this.table].filter((row) => this.filters.every((filter) => filter(row)));
  }
  async maybeSingle() {
    return { data: this.rows().at(-1) ?? null, error: null };
  }
  then(resolve: (value: { error: null }) => void) {
    if (this.patch) for (const row of this.rows()) Object.assign(row, this.patch);
    resolve({ error: null });
  }
}

let db: FakeDb;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db }));

const { confirmOrderPayment, processWebhookEvent, reconcile, settleExpiredOrder } = await import("./service");

// ── 픽스처 ───────────────────────────────────────────────────────────────────
const MEMBER = "member-1";

function seedOrder(status: OrderStatus = "pending_payment", total = 33000) {
  const order = { id: "order-1", order_no: "GG20261127-ABC", member_id: MEMBER, status, total_amount: total };
  db.tables.orders.push(order);
  return order;
}

function payment(overrides: Partial<TossPayment> = {}): { payment: TossPayment; raw: Row } {
  const value: TossPayment = {
    paymentKey: "pk_1",
    orderId: "GG20261127-ABC",
    status: "DONE",
    method: "카드",
    totalAmount: 33000,
    balanceAmount: 33000,
    approvedAt: "2026-11-27T10:00:00+09:00",
    virtualAccount: null,
    secret: null,
    ...overrides,
  };
  return { payment: value, raw: { ...value } };
}

beforeEach(() => {
  db = new FakeDb();
  vi.clearAllMocks();
});

describe("confirmOrderPayment — successUrl 처리", () => {
  it("쿼리 금액이 주문 금액과 다르면 승인 API 를 호출하지 않는다", async () => {
    seedOrder();
    const outcome = await confirmOrderPayment({ memberId: MEMBER, orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 100 });
    expect(outcome).toMatchObject({ kind: "failed", code: "AMOUNT_MISMATCH" });
    expect(toss.confirmPayment).not.toHaveBeenCalled();
  });

  it("다른 회원의 주문은 승인하지 않는다", async () => {
    seedOrder();
    const outcome = await confirmOrderPayment({ memberId: "someone", orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 33000 });
    expect(outcome).toMatchObject({ kind: "failed", code: "ORDER_NOT_FOUND" });
    expect(toss.confirmPayment).not.toHaveBeenCalled();
  });

  it("승인 → 결제완료 전이, 승인 금액은 서버 주문 금액을 보낸다", async () => {
    seedOrder();
    toss.confirmPayment.mockResolvedValue(payment());
    const outcome = await confirmOrderPayment({ memberId: MEMBER, orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 33000 });
    expect(outcome).toEqual({ kind: "paid", orderNo: "GG20261127-ABC" });
    expect(toss.confirmPayment).toHaveBeenCalledWith({ paymentKey: "pk_1", orderId: "GG20261127-ABC", amount: 33000 });
    expect(db.tables.orders[0].status).toBe("paid");
    expect(db.tables.payments).toHaveLength(1);
  });

  it("승인 응답 금액이 다르면 즉시 전액 취소한다", async () => {
    seedOrder();
    toss.confirmPayment.mockResolvedValue(payment({ totalAmount: 1000, balanceAmount: 1000 }));
    toss.cancelPayment.mockResolvedValue(payment({ status: "CANCELED", totalAmount: 1000, balanceAmount: 0 }));
    const outcome = await confirmOrderPayment({ memberId: MEMBER, orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 33000 });
    expect(outcome).toMatchObject({ kind: "failed", code: "AMOUNT_MISMATCH" });
    expect(toss.cancelPayment).toHaveBeenCalledTimes(1);
    expect(db.tables.orders[0].status).toBe("pending_payment");
  });

  it("가상계좌 발급 → 입금대기, 입금 기한을 주문 만료 시각으로", async () => {
    seedOrder();
    const va = { accountNumber: "123", bankCode: "88", customerName: "홍길동", dueDate: "2026-11-28T10:00:00+09:00" };
    toss.confirmPayment.mockResolvedValue(
      payment({ status: "WAITING_FOR_DEPOSIT", method: "가상계좌", virtualAccount: va, secret: "s3cret" }),
    );
    const outcome = await confirmOrderPayment({ memberId: MEMBER, orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 33000 });
    expect(outcome).toMatchObject({ kind: "awaiting_deposit" });
    expect(db.tables.orders[0].status).toBe("awaiting_deposit");
    expect(db.tables.orders[0].expires_at).toBe(va.dueDate);
    expect(db.tables.payments[0].va_secret).toBe("s3cret");
  });

  it("이미 결제완료된 주문을 다시 열면 승인 없이 결과만 돌려준다 (새로고침)", async () => {
    seedOrder("paid");
    const outcome = await confirmOrderPayment({ memberId: MEMBER, orderNo: "GG20261127-ABC", paymentKey: "pk_1", amount: 33000 });
    expect(outcome).toEqual({ kind: "paid", orderNo: "GG20261127-ABC" });
    expect(toss.confirmPayment).not.toHaveBeenCalled();
  });
});

describe("웹훅", () => {
  it("가상계좌 입금 콜백: secret 이 다르면 아무것도 바꾸지 않는다", async () => {
    seedOrder("awaiting_deposit");
    db.tables.payments.push({ order_id: "order-1", payment_key: "pk_1", va_secret: "real" });
    const result = await processWebhookEvent(db as never, { secret: "forged", status: "DONE", orderId: "GG20261127-ABC" });
    expect(result).toBe("secret_mismatch");
    expect(toss.getPaymentByOrderId).not.toHaveBeenCalled();
    expect(db.tables.orders[0].status).toBe("awaiting_deposit");
  });

  it("가상계좌 입금 콜백: secret 일치 → 토스 재조회 결과로 결제완료", async () => {
    seedOrder("awaiting_deposit");
    db.tables.payments.push({ order_id: "order-1", payment_key: "pk_1", va_secret: "real" });
    toss.getPaymentByOrderId.mockResolvedValue(payment({ method: "가상계좌" }));
    const result = await processWebhookEvent(db as never, { secret: "real", status: "DONE", orderId: "GG20261127-ABC" });
    expect(result).toBe("paid");
    expect(db.tables.orders[0].status).toBe("paid");
  });

  it("본문 상태가 아니라 재조회 상태를 따른다", async () => {
    seedOrder("pending_payment");
    toss.getPayment.mockResolvedValue(payment({ status: "ABORTED" }));
    const result = await processWebhookEvent(db as never, {
      eventType: "PAYMENT_STATUS_CHANGED",
      data: { paymentKey: "pk_1", status: "DONE" },
    });
    expect(result).toBe("expired");
    expect(db.tables.orders[0].status).toBe("expired");
  });

  it("같은 승인 신호가 두 번 와도 한 번만 전이된다", async () => {
    seedOrder("pending_payment");
    toss.getPayment.mockResolvedValue(payment());
    const body = { eventType: "PAYMENT_STATUS_CHANGED", data: { paymentKey: "pk_1" } };
    await processWebhookEvent(db as never, body);
    await processWebhookEvent(db as never, body);
    expect(db.rpcCalls.filter((call) => call.to === "paid")).toHaveLength(1);
    expect(db.tables.payments).toHaveLength(1);
  });
});

describe("만료 · 늦은 승인", () => {
  it("만료된 주문에 승인이 들어오면 자동 전액 취소한다", async () => {
    const order = seedOrder("expired");
    toss.cancelPayment.mockResolvedValue(payment({ status: "CANCELED", balanceAmount: 0 }));
    const result = await reconcile(db as never, { ...order, status: "pending_payment" }, payment().payment);
    expect(result).toBe("late_approval_canceled");
    expect(toss.cancelPayment).toHaveBeenCalledTimes(1);
  });

  it("결제 기록이 없는 결제대기 주문은 만료된다", async () => {
    seedOrder("pending_payment");
    const { TossApiError } = await import("@/lib/integrations/pg/toss/client");
    toss.getPaymentByOrderId.mockRejectedValue(new TossApiError("NOT_FOUND_PAYMENT", "없음", 404));
    const result = await settleExpiredOrder(db as never, "GG20261127-ABC");
    expect(result).toBe("expired");
    expect(db.rpcCalls.at(-1)).toEqual({ to: "expired", actor: "system" });
  });

  it("만료 직전 승인됐는데 기록이 빠진 주문은 만료 대신 결제완료로 살린다", async () => {
    seedOrder("pending_payment");
    toss.getPaymentByOrderId.mockResolvedValue(payment());
    const result = await settleExpiredOrder(db as never, "GG20261127-ABC");
    expect(result).toBe("paid");
    expect(db.tables.orders[0].status).toBe("paid");
  });

  it("입금 기한이 지난 가상계좌는 취소하고 만료한다", async () => {
    seedOrder("awaiting_deposit");
    toss.getPaymentByOrderId.mockResolvedValue(payment({ status: "WAITING_FOR_DEPOSIT", method: "가상계좌" }));
    toss.cancelPayment.mockResolvedValue(payment({ status: "CANCELED", method: "가상계좌", balanceAmount: 0 }));
    const result = await settleExpiredOrder(db as never, "GG20261127-ABC");
    expect(result).toBe("deposit_expired");
    expect(db.tables.orders[0].status).toBe("expired");
  });
});
