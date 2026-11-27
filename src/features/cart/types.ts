/** 장바구니 타입 — Figma 최종화면 / 장바구니(상품있음)_PC (node 277:7571) */

export type CartLine = {
  /** cart_items.id */
  id: string;
  productId: string;
  optionId: string | null;
  slug: string;
  imageSrc: string;
  name: string;
  option: string;
  /** 정가(원 단위 정수). 할인이 없으면 비운다 */
  originalPrice?: number;
  /** 지금의 판매가 (원 단위 정수). 최종 금액은 주문 생성 시 서버가 다시 계산한다 */
  price: number;
  quantity: number;
  /** 판매중이 아니면 주문할 수 없다 */
  purchasable: boolean;
};

export type CartTab = "domestic" | "overseas";
