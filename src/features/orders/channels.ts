/**
 * 판매 채널 — DB enum `sales_channel` (0001_members.sql) 과 같은 값.
 * mode: 채널이 API 를 주면 자동 수집, 아니면 CSV 반자동 (AGENTS.md §3).
 * 각 채널의 실제 연동 방식은 계약·API 확인 후 확정한다.
 */
export const SALES_CHANNELS = [
  { id: "cafe24", label: "카페24", mode: "api" },
  { id: "bstage", label: "b.stage", mode: "csv" },
  { id: "musinsa", label: "무신사", mode: "csv" },
  { id: "membership", label: "멤버십몰", mode: "csv" },
  { id: "youtube", label: "유튜브 쇼핑", mode: "api" },
] as const;

export type SalesChannelId = (typeof SALES_CHANNELS)[number]["id"];

/** 자사몰(국내샵) — 외부 채널이 아니라 내 DB 가 원본인 주문. CSV 수집·push 대상이 아니라 목록에 넣지 않는다. */
export const OWN_CHANNEL = { id: "own", label: "자사몰" } as const;

export function channelLabel(id: string) {
  if (id === OWN_CHANNEL.id) return OWN_CHANNEL.label;
  return SALES_CHANNELS.find((channel) => channel.id === id)?.label ?? id;
}
