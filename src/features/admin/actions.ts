"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { adminForAction, writeAuditLog } from "@/features/admin/auth";
import { DEFAULT_LOCALE, isLocale, localeHref } from "@/i18n/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AdminFormState = { error?: string; message?: string; email?: string };

function localeOf(formData: FormData) {
  const value = String(formData.get("locale") ?? "");
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** 어드민 로그인 — 이메일 + 비밀번호. 로그인 후 admin_users 에 없으면 바로 로그아웃한다. */
export async function adminLogin(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  if (!hasSupabaseEnv()) return { error: "데이터베이스가 아직 연결되지 않았습니다." };

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const failed = { error: "이메일 또는 비밀번호가 올바르지 않습니다.", email };
  if (!email || !password) return failed;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return failed;

  const { data: admin } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!admin?.is_active) {
    await supabase.auth.signOut();
    return { error: "관리자 권한이 없는 계정입니다.", email };
  }

  const locale = localeOf(formData);
  const next = String(formData.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : localeHref(locale, "/admin"));
}

export async function adminLogout(formData: FormData) {
  if (hasSupabaseEnv()) await (await createClient()).auth.signOut();
  redirect(localeHref(localeOf(formData), "/admin/login"));
}

const createSchema = z.object({
  email: z.string().email("이메일 형식이 아닙니다"),
  name: z.string().min(1, "이름을 입력하세요").max(40),
  role: z.enum(["owner", "operator", "content", "cs"]),
  password: z.string().min(10, "초기 비밀번호는 10자 이상"),
});

/**
 * 관리자 추가 (ADM-CONF-002, 최고관리자 전용). Auth 사용자가 이미 있으면 그 계정에
 * 권한만 붙이고, 없으면 초기 비밀번호로 만든다 (이메일 확인 생략 — 내부 계정).
 */
export async function createAdminUser(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const actor = await adminForAction("settings");
  if ("error" in actor) return actor;

  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { email, name, role, password } = parsed.data;

  const db = createAdminClient();
  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });

  let userId = created?.user?.id;
  if (error) {
    // 이미 가입된 이메일이면 그 사용자를 찾아 권한만 붙인다.
    const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
    userId = list?.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())?.id;
    if (!userId) return { error: `계정을 만들지 못했습니다: ${error.message}` };
  }

  const { error: insertError } = await db
    .from("admin_users")
    .upsert({ user_id: userId, email, name, role, is_active: true }, { onConflict: "user_id" });
  if (insertError) return { error: insertError.message };

  await writeAuditLog(actor, { action: "admin.create", targetType: "admin_user", targetId: userId, changes: { email, role } });
  revalidatePath("/[locale]/admin/admins", "page");
  return { message: `${name}(${email}) 계정을 추가했습니다.` };
}

/** 역할 변경 · 비활성화. 자기 자신은 바꿀 수 없다 (최고관리자가 0명이 되는 것을 막는다). */
export async function updateAdminUser(formData: FormData) {
  const actor = await adminForAction("settings");
  if ("error" in actor) return;

  const userId = String(formData.get("userId") ?? "");
  if (userId === actor.userId) return;

  const role = String(formData.get("role") ?? "");
  const isActive = formData.get("isActive") === "true";
  if (!["owner", "operator", "content", "cs"].includes(role)) return;

  await createAdminClient().from("admin_users").update({ role, is_active: isActive }).eq("user_id", userId);
  await writeAuditLog(actor, { action: "admin.update", targetType: "admin_user", targetId: userId, changes: { role, isActive } });
  revalidatePath("/[locale]/admin/admins", "page");
}
