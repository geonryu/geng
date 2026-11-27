/**
 * 토스페이먼츠 결제 API 어댑터 (서버 전용).
 *
 * - 인증: 시크릿 키 Basic auth (`${TOSS_SECRET_KEY}:` base64). 시크릿 키는 브라우저에 절대 보내지 않는다.
 * - 멱등: 승인·취소 요청에 Idempotency-Key 를 붙여 재시도가 이중 처리되지 않게 한다.
 * - 이 파일은 HTTP 호출만 책임진다. 금액 대조·상태 전이는 features/payments 가 한다.
 *
 * 참고: https://docs.tosspayments.com/reference
 */
const API_BASE = "https://api.tosspayments.com/v1";

export type TossPaymentStatus =
  | "READY"
  | "IN_PROGRESS"
  | "WAITING_FOR_DEPOSIT"
  | "DONE"
  | "CANCELED"
  | "PARTIAL_CANCELED"
  | "ABORTED"
  | "EXPIRED";

export type TossVirtualAccount = {
  accountNumber: string;
  bankCode: string;
  customerName: string;
  dueDate: string;
};

/** 결제(Payment) 객체 중 우리가 쓰는 필드만. 나머지는 raw 로 그대로 저장한다. */
export type TossPayment = {
  paymentKey: string;
  orderId: string;
  status: TossPaymentStatus;
  method: string | null;
  totalAmount: number;
  balanceAmount: number;
  approvedAt: string | null;
  virtualAccount: TossVirtualAccount | null;
  /** 가상계좌 입금 웹훅(DEPOSIT_CALLBACK) 검증용 */
  secret: string | null;
};

export type TossRefundAccount = {
  /** 은행 코드 (토스 은행 코드표) */
  bank: string;
  accountNumber: string;
  holderName: string;
};

export class TossApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
  }
}

export function isTossConfigured(): boolean {
  return Boolean(process.env.TOSS_SECRET_KEY);
}

function authHeader(): string {
  // server-only 패키지는 승인 전이라 런타임 가드로 막는다 (lib/supabase/admin.ts 와 같은 방식).
  if (typeof window !== "undefined") {
    throw new Error("토스페이먼츠 시크릿 키 호출은 서버에서만 할 수 있습니다.");
  }
  const secret = process.env.TOSS_SECRET_KEY;
  if (!secret) throw new TossApiError("NOT_CONFIGURED", "TOSS_SECRET_KEY 가 설정되지 않았습니다.", 0);
  return `Basic ${Buffer.from(`${secret}:`).toString("base64")}`;
}

async function call(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; idempotencyKey?: string },
): Promise<{ payment: TossPayment; raw: Record<string, unknown> }> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: init.method,
    headers: {
      Authorization: authHeader(),
      "Content-Type": "application/json",
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });

  const raw = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new TossApiError(
      String(raw.code ?? "UNKNOWN"),
      String(raw.message ?? `토스페이먼츠 응답 오류 (${response.status})`),
      response.status,
    );
  }
  return { payment: toPayment(raw), raw };
}

export function toPayment(raw: Record<string, unknown>): TossPayment {
  const va = raw.virtualAccount as Record<string, unknown> | null | undefined;
  return {
    paymentKey: String(raw.paymentKey),
    orderId: String(raw.orderId),
    status: raw.status as TossPaymentStatus,
    method: (raw.method as string | null) ?? null,
    totalAmount: Number(raw.totalAmount),
    balanceAmount: Number(raw.balanceAmount ?? raw.totalAmount),
    approvedAt: (raw.approvedAt as string | null) ?? null,
    virtualAccount: va
      ? {
          accountNumber: String(va.accountNumber),
          bankCode: String(va.bankCode),
          customerName: String(va.customerName ?? ""),
          dueDate: String(va.dueDate),
        }
      : null,
    secret: (raw.secret as string | null) ?? null,
  };
}

/** 결제 승인. successUrl 로 돌아온 값을 서버 주문 금액과 대조한 뒤에만 호출한다. */
export function confirmPayment(input: { paymentKey: string; orderId: string; amount: number }) {
  return call("/payments/confirm", {
    method: "POST",
    body: input,
    idempotencyKey: `confirm-${input.orderId}`,
  });
}

export function getPayment(paymentKey: string) {
  return call(`/payments/${encodeURIComponent(paymentKey)}`, { method: "GET" });
}

export function getPaymentByOrderId(orderId: string) {
  return call(`/payments/orders/${encodeURIComponent(orderId)}`, { method: "GET" });
}

/** 결제 취소. cancelAmount 를 비우면 전액 취소. 가상계좌 입금분은 환불 계좌가 필요하다. */
export function cancelPayment(
  paymentKey: string,
  input: {
    reason: string;
    idempotencyKey: string;
    cancelAmount?: number;
    refundReceiveAccount?: TossRefundAccount;
  },
) {
  return call(`/payments/${encodeURIComponent(paymentKey)}/cancel`, {
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      cancelReason: input.reason,
      ...(input.cancelAmount !== undefined ? { cancelAmount: input.cancelAmount } : {}),
      ...(input.refundReceiveAccount ? { refundReceiveAccount: input.refundReceiveAccount } : {}),
    },
  });
}
