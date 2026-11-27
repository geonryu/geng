import { beforeEach, describe, expect, it, vi } from "vitest";

const toss = vi.hoisted(() => ({ cancelPayment: vi.fn() }));
vi.mock("@/lib/integrations/pg/toss/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/integrations/pg/toss/client")>();
  return { ...actual, cancelPayment: toss.cancelPayment };
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => null }));

const { refundClaim } = await import("./service");
const { TossApiError } = await import("@/lib/integrations/pg/toss/client");

type Row = Record<string, unknown>;

/** refundClaim 이 쓰는 체인만 흉내 낸다: claims/payments 조회, payments upsert, rpc 2종 */
function fakeDb(claim: Row, payment: Row | null, quoteCash: number) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "quote_claim_refund") {
      return {
        data: [{ items_amount: 40000, coupon_share: 0, shipping_deduction: 6000, cash_amount: quoteCash, points_restore: 0, points_revoke: 0, revoke_shortage: 0 }],
        error: null,
      };
    }
    if (name === "begin_claim_refund") return { data: quoteCash, error: null };
    if (name === "complete_claim_refund") return { data: null, error: null };
    throw new Error(name);
  });
  const from = (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: table === "claims" ? claim : payment, error: null }),
      upsert: async () => ({ error: null }),
    };
    return chain;
  };
  return { db: { from, rpc }, rpc };
}

const CLAIM = { id: "c1", status: "collected", claim_type: "return", order_id: "o1", refund_bank: null, refund_account_number: null, refund_holder_name: null };
const PAYMENT = { payment_key: "pk_1", method: "카드" };
const canceledPayment = {
  payment: { paymentKey: "pk_1", orderId: "GG1", status: "PARTIAL_CANCELED", method: "카드", totalAmount: 72000, balanceAmount: 38000, approvedAt: null, virtualAccount: null, secret: null },
  raw: {},
};

beforeEach(() => vi.clearAllMocks());

describe("refundClaim", () => {
  it("견적 금액만큼 부분취소한 뒤 장부를 확정한다", async () => {
    const { db, rpc } = fakeDb(CLAIM, PAYMENT, 34000);
    toss.cancelPayment.mockResolvedValue(canceledPayment);
    const result = await refundClaim(db as never, "c1", "admin-1");
    expect(result.ok).toBe(true);
    expect(toss.cancelPayment).toHaveBeenCalledWith("pk_1", expect.objectContaining({ cancelAmount: 34000, idempotencyKey: "claim-c1" }));
    expect(rpc).toHaveBeenLastCalledWith("complete_claim_refund", { p_claim_id: "c1", p_cash_canceled: 34000, p_actor: "admin-1" });
  });

  it("토스 취소가 실패하면 장부를 확정하지 않는다", async () => {
    const { db, rpc } = fakeDb(CLAIM, PAYMENT, 34000);
    toss.cancelPayment.mockRejectedValue(new TossApiError("NOT_CANCELABLE_AMOUNT", "취소 불가", 400));
    const result = await refundClaim(db as never, "c1", "admin-1");
    expect(result.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalledWith("complete_claim_refund", expect.anything());
  });

  it("회수 확인 전 반품은 환불하지 않는다", async () => {
    const { db } = fakeDb({ ...CLAIM, status: "approved" }, PAYMENT, 34000);
    const result = await refundClaim(db as never, "c1", "admin-1");
    expect(result.ok).toBe(false);
    expect(toss.cancelPayment).not.toHaveBeenCalled();
  });

  it("가상계좌 결제인데 환불 계좌가 없으면 취소를 요청하지 않는다", async () => {
    const { db } = fakeDb(CLAIM, { payment_key: "pk_1", method: "가상계좌" }, 34000);
    const result = await refundClaim(db as never, "c1", "admin-1");
    expect(result.ok).toBe(false);
    expect(toss.cancelPayment).not.toHaveBeenCalled();
  });

  it("환불액 전부가 적립금 복원이면 토스를 호출하지 않고 장부만 확정한다", async () => {
    const { db, rpc } = fakeDb(CLAIM, PAYMENT, 0);
    const result = await refundClaim(db as never, "c1", "admin-1");
    expect(result.ok).toBe(true);
    expect(toss.cancelPayment).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenLastCalledWith("complete_claim_refund", expect.objectContaining({ p_cash_canceled: 0 }));
  });
});
