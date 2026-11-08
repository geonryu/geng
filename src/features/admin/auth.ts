import { redirect } from "next/navigation";
import { cache } from "react";

import { canAccess, type AdminArea, type AdminRole } from "@/features/admin/permissions";
import { localePath } from "@/i18n/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 관리자 DAL. proxy 는 로그인 여부만 보고, 관리자인지·어느 메뉴를 쓸 수 있는지는
 * 여기서 판단한다 (Next 16 인증 가이드: 검사는 데이터에 가장 가까운 곳에서).
 *
 * 어드민 화면의 조회는 로그인 세션 클라이언트로 한다 — RLS 의 is_admin() 정책이
 * 한 번 더 막아 준다. service role 은 권한 확인을 통과한 쓰기에만 쓴다.
 */
export type Admin = {
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
};

export const getCurrentAdmin = cache(async (): Promise<Admin | null> => {
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("admin_users")
    .select("user_id, email, name, role, is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!data || !data.is_active) return null;
  return { userId: data.user_id, email: data.email, name: data.name, role: data.role };
});

/**
 * 어드민 화면 · 서버 액션 진입점. 관리자가 아니면 어드민 로그인으로,
 * 권한 없는 영역이면 대시보드로 보낸다.
 */
export async function requireAdmin(area: AdminArea): Promise<Admin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(await localePath("/admin/login?denied=1"));
  if (!canAccess(admin.role, area)) redirect(await localePath("/admin?forbidden=1"));
  return admin;
}

/**
 * 서버 액션용. redirect 대신 결과로 돌려준다 — 액션은 root params 를 못 쓰고,
 * 폼에 에러 문구로 보여주는 편이 낫다.
 */
export async function adminForAction(area: AdminArea): Promise<Admin | { error: string }> {
  const admin = await getCurrentAdmin();
  if (!admin) return { error: "관리자 로그인이 필요합니다." };
  if (!canAccess(admin.role, area)) return { error: "이 메뉴의 권한이 없습니다." };
  return admin;
}

/** 감사 로그 (REQ002-05). 실패해도 본 작업을 되돌리지 않는다 — 대신 서버 로그에 남긴다. */
export async function writeAuditLog(
  admin: Admin,
  entry: { action: string; targetType: string; targetId?: string; changes?: Record<string, unknown> },
) {
  const { error } = await createAdminClient().from("admin_audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId ?? null,
    changes: entry.changes ?? {},
  });
  if (error) console.error("[audit] 기록 실패", entry.action, error.message);
}
