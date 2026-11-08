/**
 * 역할별 접근 영역 (REQ004-04). DB 의 admin_role enum (0007_admin.sql) 과 같은 값.
 * 메뉴 노출과 서버 측 requireAdmin(area) 가 같은 표를 본다.
 */
export type AdminRole = "owner" | "operator" | "content" | "cs";

export type AdminArea =
  | "dashboard"
  | "orders"
  | "schedules"
  | "inventory"
  | "content"
  | "channels"
  | "settings";

export const ROLE_LABEL: Record<AdminRole, string> = {
  owner: "최고관리자",
  operator: "운영",
  content: "콘텐츠",
  cs: "CS",
};

const ROLE_AREAS: Record<AdminRole, AdminArea[]> = {
  owner: ["dashboard", "orders", "schedules", "inventory", "content", "channels", "settings"],
  operator: ["dashboard", "orders", "schedules", "inventory", "content", "channels"],
  content: ["dashboard", "schedules", "content"],
  cs: ["dashboard", "orders"],
};

export function canAccess(role: AdminRole, area: AdminArea) {
  return ROLE_AREAS[role].includes(area);
}
