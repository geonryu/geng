import { cafe24 } from "@/lib/integrations/cafe24/admin-api";
import { ChannelPermanentError, type ChannelPushAdapter } from "@/lib/integrations/types";

/**
 * 채널 → push 어댑터. API 를 주지 않는 채널(b.stage · 무신사 · 멤버십몰)은
 * 어댑터가 없고 CSV 내보내기로 넘긴다. 유튜브 쇼핑은 연동 방식 확정 전이다 (REQ005-01).
 */
const ADAPTERS: Partial<Record<string, ChannelPushAdapter>> = {
  cafe24,
};

export function pushAdapterFor(channel: string): ChannelPushAdapter {
  const adapter = ADAPTERS[channel];
  if (!adapter) {
    throw new ChannelPermanentError(`${channel} 은(는) API push 를 지원하지 않습니다. CSV 내보내기를 쓰세요.`);
  }
  return adapter;
}

export function hasPushAdapter(channel: string) {
  return channel in ADAPTERS;
}
