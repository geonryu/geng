/**
 * 외부 채널 어댑터 — 외부와 통신하는 코드는 lib/integrations 에만 둔다 (AGENTS.md §5).
 * 쓰기 방향은 내 DB → 채널(push) 뿐이다.
 */
export type ProductDisplayStatus = "draft" | "display" | "on_sale" | "sale_ended" | "hidden";

export interface ChannelPushAdapter {
  /** 인증 정보가 서버 환경변수에 있는지 */
  isConfigured(): boolean;
  setProductStatus(externalProductId: string, status: ProductDisplayStatus): Promise<void>;
  setStock(externalProductId: string, externalVariantId: string | null, quantity: number): Promise<void>;
}

/** 재시도해도 소용없는 실패 (설정 누락·매핑 없음). 잡이 재시도하지 않고 바로 실패로 기록한다. */
export class ChannelPermanentError extends Error {}
