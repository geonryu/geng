import type { StatusTone } from "@/components/ui/status-badge";

/** 교환/반품 표시값 — 0015_claims.sql 의 check 값과 같다. */
export const CLAIM_STATUSES = ["requested", "approved", "collected", "completed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** 아직 관리자 처리가 남은 상태 (목록에서 먼저 보인다) */
export const OPEN_CLAIM_STATUSES: ClaimStatus[] = ["requested", "approved", "collected"];

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  requested: "접수",
  approved: "승인",
  collected: "회수완료",
  completed: "처리완료",
  rejected: "거절",
};

export const CLAIM_STATUS_TONE: Record<ClaimStatus, StatusTone> = {
  requested: "attention",
  approved: "active",
  collected: "active",
  completed: "disabled",
  rejected: "disabled",
};

export const CLAIM_TYPE_LABEL: Record<string, string> = { return: "반품", exchange: "교환" };

export const CLAIM_REASON_LABEL: Record<string, string> = {
  change_of_mind: "단순변심",
  defect: "불량",
  wrong_item: "오배송",
};

export function isClaimStatus(value: unknown): value is ClaimStatus {
  return typeof value === "string" && (CLAIM_STATUSES as readonly string[]).includes(value);
}

export function claimStatusLabel(status: string) {
  return isClaimStatus(status) ? CLAIM_STATUS_LABEL[status] : status;
}

export function claimStatusTone(status: string): StatusTone {
  return isClaimStatus(status) ? CLAIM_STATUS_TONE[status] : "neutral";
}

/** 환불 계좌번호는 끝 4자리만 보인다. */
export function maskAccount(value: string | null) {
  if (!value) return "-";
  const digits = value.replace(/\s/g, "");
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}
