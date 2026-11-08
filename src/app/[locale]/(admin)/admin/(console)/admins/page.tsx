import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { AdminTable } from "@/components/ui/admin-table";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { updateAdminUser } from "@/features/admin/actions";
import { requireAdmin } from "@/features/admin/auth";
import { AdminUserForm } from "@/features/admin/components/admin-user-form";
import { ROLE_LABEL } from "@/features/admin/permissions";
import { listAdminUsers, type AdminUserRow } from "@/features/admin/queries";
import { kstDateTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "관리자 계정" };

const ROLE_HELP = [
  ["최고관리자", "전체 메뉴 + 관리자 계정·변경 이력"],
  ["운영", "주문 · 예약 · 재고 · 콘텐츠 · 채널"],
  ["콘텐츠", "예약 · 콘텐츠"],
  ["CS", "주문 조회"],
];

/** 관리자 계정/권한 (IA: ADM-CONF-002 · REQ004-04). 최고관리자만 들어온다. */
export default async function AdminUsersPage() {
  const me = await requireAdmin("settings");
  const admins = await listAdminUsers();

  return (
    <>
      <AdminPageHeader section="설정" title="관리자 계정" description="역할에 따라 보이는 메뉴와 할 수 있는 일이 정해집니다. 바뀐 권한은 다음 화면 이동부터 적용됩니다." />

      <dl className="grid gap-px overflow-hidden rounded-field border border-line bg-line sm:grid-cols-4">
        {ROLE_HELP.map(([role, desc]) => (
          <div key={role} className="flex flex-col gap-1 bg-white px-5 py-4">
            <dt className="text-[14px] font-bold text-ink">{role}</dt>
            <dd className="text-[13px] text-muted">{desc}</dd>
          </div>
        ))}
      </dl>

      <AdminUserForm />

      <AdminTable<AdminUserRow>
        rows={admins}
        rowKey={(row) => row.userId}
        columns={[
          { key: "name", label: "이름", width: "1fr", render: (row) => row.name },
          { key: "email", label: "이메일", width: "1.6fr", render: (row) => row.email },
          { key: "created", label: "추가일", width: "160px", render: (row) => kstDateTime(row.createdAt) },
          {
            key: "edit",
            label: "역할 · 상태",
            width: "2fr",
            render: (row) =>
              row.userId === me.userId ? (
                <span className="flex items-center gap-2">
                  {ROLE_LABEL[row.role]} <StatusBadge>나</StatusBadge>
                </span>
              ) : (
                <form action={updateAdminUser} className="flex items-center gap-2">
                  <input type="hidden" name="userId" value={row.userId} />
                  <select name="role" defaultValue={row.role} className="h-[30px] rounded-field border border-line px-2 text-[13px]">
                    {Object.entries(ROLE_LABEL).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select name="isActive" defaultValue={String(row.isActive)} className="h-[30px] rounded-field border border-line px-2 text-[13px]">
                    <option value="true">사용</option>
                    <option value="false">중지</option>
                  </select>
                  <button type="submit" className={buttonClass({ tone: "outline", size: "sm" })}>
                    저장
                  </button>
                </form>
              ),
          },
        ]}
      />
    </>
  );
}
