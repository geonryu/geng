import {
  ChannelPermanentError,
  type ChannelPushAdapter,
  type ProductDisplayStatus,
} from "@/lib/integrations/types";

/**
 * 카페24 Admin API 어댑터 (push 전용).
 *
 * 페이싱: Leaky Bucket(버킷 10, 초당 1 회복). 호출부(Inngest 함수)가 채널 키로
 * throttle 1건/1초를 걸어 둔다 — 이 파일은 단건 호출만 책임진다.
 *
 * 인증: OAuth 액세스 토큰을 CAFE24_ACCESS_TOKEN 으로 받는다. 토큰 갱신(refresh)은
 * 앱 승인 후 별도 잡으로 붙인다. 엔드포인트·필드명은 카페24 개발자센터 문서로
 * 실연동 전에 다시 확인해야 한다.
 */
function env() {
  return {
    mallId: process.env.CAFE24_MALL_ID,
    token: process.env.CAFE24_ACCESS_TOKEN,
    shopNo: Number(process.env.CAFE24_SHOP_NO ?? 1),
    // 비우면 앱에 설정된 기본 버전을 쓴다.
    apiVersion: process.env.CAFE24_API_VERSION,
  };
}

/** 내 상태값 → 카페24 진열(display) · 판매(selling) 플래그 */
const FLAGS: Record<ProductDisplayStatus, { display: "T" | "F"; selling: "T" | "F" }> = {
  draft: { display: "F", selling: "F" },
  display: { display: "T", selling: "F" },
  on_sale: { display: "T", selling: "T" },
  sale_ended: { display: "T", selling: "F" },
  hidden: { display: "F", selling: "F" },
};

async function request(path: string, body: unknown) {
  const { mallId, token, apiVersion } = env();
  if (!mallId || !token) {
    throw new ChannelPermanentError("카페24 연동이 설정되지 않았습니다 (CAFE24_MALL_ID · CAFE24_ACCESS_TOKEN).");
  }

  const response = await fetch(`https://${mallId}.cafe24api.com/api/v2/admin${path}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(apiVersion ? { "X-Cafe24-Api-Version": apiVersion } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    const message = `카페24 ${response.status}: ${text.slice(0, 300)}`;
    // 429(버킷 초과)·5xx 는 재시도 대상, 나머지 4xx 는 요청 자체가 틀린 것
    if (response.status === 429 || response.status >= 500) throw new Error(message);
    throw new ChannelPermanentError(message);
  }
}

export const cafe24: ChannelPushAdapter = {
  isConfigured() {
    const { mallId, token } = env();
    return Boolean(mallId && token);
  },

  async setProductStatus(externalProductId, status) {
    await request(`/products/${encodeURIComponent(externalProductId)}`, {
      shop_no: env().shopNo,
      request: FLAGS[status],
    });
  },

  async setStock(externalProductId, externalVariantId, quantity) {
    if (!externalVariantId) {
      throw new ChannelPermanentError("카페24 재고는 품목(variant) 코드가 필요합니다. 채널 SKU 매핑을 확인하세요.");
    }
    await request(
      `/products/${encodeURIComponent(externalProductId)}/variants/${encodeURIComponent(externalVariantId)}/inventories`,
      { shop_no: env().shopNo, request: { quantity } },
    );
  },
};
