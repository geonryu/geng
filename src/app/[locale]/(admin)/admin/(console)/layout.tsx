import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { getCurrentAdmin } from "@/features/admin/auth";
import { localePath } from "@/i18n/server";

export const metadata: Metadata = {
  title: { template: "%s | Gen.G Admin", default: "Gen.G Admin" },
  robots: { index: false, follow: false },
};

/**
 * 어드민 셸 (IA: ADM-LAY-001). `(console)` 그룹이라 URL 에 드러나지 않고,
 * 로그인 · 컴포넌트 카탈로그는 이 셸 밖에 있다.
 *
 * 여기서 관리자 여부를 한 번 보고, 각 화면은 requireAdmin(area) 로 역할까지 다시 본다.
 * 레이아웃은 화면 이동 때 다시 렌더되지 않으므로 화면 쪽 검사가 실제 방어선이다.
 */
export default async function AdminConsoleLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(await localePath("/admin/login?denied=1"));

  return (
    <div className="flex min-h-screen flex-1 flex-col bg-white lg:h-screen lg:flex-row">
      <AdminSidebar name={admin.name} role={admin.role} />
      <main className="flex flex-1 flex-col gap-8 px-4 py-8 md:px-8 lg:overflow-y-auto lg:px-10">{children}</main>
    </div>
  );
}
