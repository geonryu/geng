import { Inngest } from "inngest";

/**
 * Inngest 클라이언트. 백그라운드 잡 · 예약 실행 · 외부 연동은 전부 여기를 거친다 (AGENTS.md §4).
 *
 * 로컬: `npx inngest-cli@latest dev` 를 띄우면 /api/inngest 를 찾아 함수를 등록한다.
 * 배포: INNGEST_EVENT_KEY · INNGEST_SIGNING_KEY 를 서버 환경변수로 둔다.
 */
export const inngest = new Inngest({ id: "geng-store" });

/** 이벤트 이름 — 보내는 쪽과 받는 쪽이 같은 문자열을 쓰도록 한곳에 둔다. */
export const EVENTS = {
  orderImportCommit: "ingestion/orders.commit",
  inventoryImportCommit: "ingestion/inventory.commit",
  productStatusPush: "channel/product-status.push",
  inventoryPush: "channel/inventory.push",
  tossWebhook: "payments/toss.webhook",
} as const;
