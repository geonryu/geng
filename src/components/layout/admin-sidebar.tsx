"use client";

import { usePathname } from "next/navigation";

import { ADMIN_NAV } from "@/components/layout/admin-nav";
import { LocaleLink } from "@/components/ui/locale-link";
import { Logo } from "@/components/ui/logo";
import { adminLogout } from "@/features/admin/actions";
import { ROLE_LABEL, canAccess, type AdminRole } from "@/features/admin/permissions";
import { splitLocale } from "@/i18n/config";
import { useLocale } from "@/i18n/locale-context";
import { cn } from "@/lib/utils/cn";

/**
 * 어드민 좌측 메뉴 (IA: ADM-LAY-001). 역할에 없는 그룹은 아예 그리지 않는다.
 * 활성 항목은 ink 배경 + 흰 볼드(Box Tab 의 활성 표현), 준비 중 메뉴는 링크 없이 흐리게.
 */
export function AdminSidebar({ name, role }: { name: string; role: AdminRole }) {
  const { rest } = splitLocale(usePathname());
  const locale = useLocale();
  // 가장 길게 일치하는 메뉴 하나만 활성 — /admin/orders/import 에서 /admin/orders 까지 켜지지 않게.
  const hrefs = ["/admin", ...ADMIN_NAV.flatMap((group) => group.items.filter((i) => i.ready).map((i) => i.href))];
  const activeHref = hrefs
    .filter((href) => rest === href || (href !== "/admin" && rest.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === activeHref;

  const itemClass = "flex h-9 items-center rounded-field px-3 text-[14px]";

  return (
    <nav
      aria-label="관리자 메뉴"
      className="flex w-full flex-col gap-5 border-line bg-white p-4 lg:h-full lg:w-[232px] lg:shrink-0 lg:overflow-y-auto lg:border-r"
    >
      <LocaleLink href="/admin" className="flex items-center gap-2 px-3 pt-1">
        <Logo className="size-6" />
        <span className="text-[16px] font-bold text-ink">Gen.G Admin</span>
      </LocaleLink>

      <LocaleLink
        href="/admin"
        aria-current={isActive("/admin") ? "page" : undefined}
        className={cn(itemClass, isActive("/admin") ? "bg-ink font-bold text-white" : "text-ink hover:bg-surface-soft")}
      >
        대시보드
      </LocaleLink>

      {ADMIN_NAV.filter((group) => canAccess(role, group.area)).map((group) => (
        <div key={group.title} className="flex flex-col gap-[2px]">
          <p className="px-3 pb-1 text-[12px] font-bold text-muted">{group.title}</p>
          {group.items.map((item) =>
            item.ready ? (
              <LocaleLink
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(itemClass, isActive(item.href) ? "bg-ink font-bold text-white" : "text-ink hover:bg-surface-soft")}
              >
                {item.label}
              </LocaleLink>
            ) : (
              <span
                key={item.href}
                aria-disabled="true"
                title={`${item.iaId} · 준비 중`}
                className={cn(itemClass, "justify-between text-muted/60")}
              >
                {item.label}
                <span className="text-[11px]">준비 중</span>
              </span>
            ),
          )}
        </div>
      ))}

      <form action={adminLogout} className="mt-auto flex items-center justify-between border-t border-line px-3 pt-4">
        <input type="hidden" name="locale" value={locale} />
        <span className="flex flex-col">
          <span className="text-[14px] font-bold text-ink">{name}</span>
          <span className="text-[12px] text-muted">{ROLE_LABEL[role]}</span>
        </span>
        <button type="submit" className="text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline">
          로그아웃
        </button>
      </form>
    </nav>
  );
}
