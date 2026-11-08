import type { Metadata } from "next";

import { Logo } from "@/components/ui/logo";
import { AdminLoginForm } from "@/features/admin/components/admin-login-form";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "관리자 로그인 | Gen.G Admin",
  robots: { index: false, follow: false },
};

/** 어드민 로그인 — 회원 로그인(아이디)과 달리 이메일로 들어온다. */
export default async function AdminLoginPage(props: PageProps<"/[locale]/admin/login">) {
  const searchParams = await props.searchParams;
  const next = typeof searchParams.next === "string" ? searchParams.next : undefined;
  const notice = !hasSupabaseEnv()
    ? "데이터베이스가 아직 연결되지 않았습니다."
    : searchParams.denied
      ? "관리자 계정으로 로그인해 주세요."
      : undefined;

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-surface-soft px-4">
      <div className="flex w-full max-w-[400px] flex-col gap-8 rounded-field border border-line bg-white p-8">
        <div className="flex items-center gap-2">
          <Logo className="size-7" />
          <h1 className="text-[20px] font-bold text-ink">Gen.G Admin</h1>
        </div>
        <AdminLoginForm next={next} notice={notice} />
      </div>
    </main>
  );
}
