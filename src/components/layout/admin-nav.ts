import type { AdminArea } from "@/features/admin/permissions";

/**
 * 어드민 메뉴 — 시트 "IA 상세(Figma 미정의)" 의 관리자 행과 맞춘다.
 * area 로 역할별 노출을 거르고(REQ004-04), ready: false 는 아직 화면이 없는 메뉴다.
 */
export type AdminNavItem = {
  iaId: string;
  label: string;
  href: string;
  ready: boolean;
};

export type AdminNavGroup = {
  title: string;
  area: AdminArea;
  items: AdminNavItem[];
};

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    title: "주문",
    area: "orders",
    items: [
      { iaId: "ADM-ORD-001", label: "통합 주문", href: "/admin/orders", ready: true },
      { iaId: "ADM-ORD-004", label: "주문 CSV 업로드", href: "/admin/orders/import", ready: true },
      { iaId: "ADM-CLM-001", label: "교환/반품", href: "/admin/claims", ready: true },
      // Pasto 연동은 이번 범위 밖 — 그 전까지 출고 단계는 주문 상세에서 수동 전환한다.
      { iaId: "ADM-FUL-001", label: "출고/배송", href: "/admin/fulfillment", ready: false },
    ],
  },
  {
    title: "상품",
    area: "products",
    items: [
      { iaId: "ADM-PROD-001", label: "상품 관리", href: "/admin/products", ready: true },
      { iaId: "ADM-PROD-004", label: "상품 Q&A", href: "/admin/products/questions", ready: true },
      { iaId: "ADM-SRCH-001", label: "검색 키워드", href: "/admin/search/keywords", ready: true },
    ],
  },
  {
    title: "예약",
    area: "schedules",
    items: [{ iaId: "ADM-SCH-001", label: "예약 캘린더", href: "/admin/schedules", ready: true }],
  },
  {
    title: "재고",
    area: "inventory",
    items: [
      { iaId: "ADM-INV-001", label: "마스터 재고", href: "/admin/inventory", ready: true },
      { iaId: "ADM-INV-002", label: "재고 업로드", href: "/admin/inventory/import", ready: true },
    ],
  },
  {
    title: "콘텐츠",
    area: "content",
    items: [
      { iaId: "ADM-CONT-001", label: "배너", href: "/admin/content/banners", ready: true },
      { iaId: "ADM-CONT-002", label: "릴리즈 스트립", href: "/admin/content/releases", ready: true },
      { iaId: "ADM-CONT-003", label: "진열 탭", href: "/admin/content/showcase", ready: true },
    ],
  },
  {
    title: "고객센터",
    area: "support",
    items: [
      { iaId: "ADM-CS-001", label: "1:1 문의", href: "/admin/support/inquiries", ready: true },
      { iaId: "ADM-CS-002", label: "공지사항", href: "/admin/support/notices", ready: true },
      { iaId: "ADM-CS-003", label: "FAQ", href: "/admin/support/faqs", ready: true },
    ],
  },
  {
    title: "프로모션",
    area: "promotions",
    items: [
      { iaId: "ADM-PRM-001", label: "쿠폰", href: "/admin/coupons", ready: true },
      { iaId: "ADM-PRM-002", label: "적립금", href: "/admin/points", ready: true },
    ],
  },
  {
    title: "채널",
    area: "channels",
    items: [{ iaId: "ADM-CH-003", label: "연동 오류/재처리", href: "/admin/channels/errors", ready: true }],
  },
  {
    title: "설정",
    area: "settings",
    items: [
      { iaId: "ADM-CONF-001", label: "쇼핑몰 설정", href: "/admin/settings/shop", ready: true },
      { iaId: "ADM-CONF-002", label: "관리자 계정", href: "/admin/admins", ready: true },
      { iaId: "ADM-LOG-001", label: "변경 이력", href: "/admin/audit-logs", ready: true },
    ],
  },
];
