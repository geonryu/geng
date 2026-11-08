/**
 * 예약 = 생성이 아니라 상태 토글 (AGENTS.md §6, REQ003-03).
 * id 는 DB enum product_status (0002_products.sql) 값과 같다.
 * 팝업은 콘텐츠 테이블이 생기면 대상에 추가한다 (IA: ADM-CONT-003).
 */
export const SCHEDULE_TARGETS = [
  { id: "product", label: "상품" },
  { id: "banner", label: "배너만" },
] as const;

export const SCHEDULE_TRANSITIONS = [
  { id: "display", label: "진열", description: "목록·상세에 보이지만 구매는 못 합니다." },
  { id: "on_sale", label: "판매", description: "보이고 구매할 수 있습니다." },
  { id: "sale_ended", label: "판매종료", description: "보이지만 구매는 못 합니다 (품절 표시)." },
  { id: "hidden", label: "노출종료", description: "목록·상세에서 내립니다." },
] as const;

export type ScheduleTargetId = (typeof SCHEDULE_TARGETS)[number]["id"];
export type ScheduleTransitionId = (typeof SCHEDULE_TRANSITIONS)[number]["id"];

export const SCHEDULE_STATUS: Record<string, { label: string; tone: "neutral" | "active" | "attention" | "disabled" }> = {
  pending: { label: "대기", tone: "neutral" },
  running: { label: "실행 중", tone: "active" },
  done: { label: "완료", tone: "disabled" },
  partial: { label: "일부 실패", tone: "attention" },
  failed: { label: "실패", tone: "attention" },
  canceled: { label: "취소", tone: "disabled" },
};

export function transitionLabel(id: string | null) {
  return SCHEDULE_TRANSITIONS.find((t) => t.id === id)?.label ?? id ?? "";
}
