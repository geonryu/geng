import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { LocaleLink } from "@/components/ui/locale-link";
import { cn } from "@/lib/utils/cn";

/**
 * 고객센터 공통 틀 — **Figma 시안 없음**.
 * 목록 화면(ProductListView)과 같은 폭 · 브레드크럼 · 24px 제목을 쓰고,
 * 하위 메뉴는 Text Tab(UnderlineTabs, node 349:18433)의 모양을 링크로 옮겼다.
 */
const SUPPORT_TABS = [
  { href: "/support/notice", label: "공지사항" },
  { href: "/support/faq", label: "FAQ" },
  { href: "/support/inquiry", label: "1:1 문의" },
] as const;

export type SupportTab = (typeof SUPPORT_TABS)[number]["href"];

export function SupportShell({
  active,
  crumbs = [],
  children,
}: {
  active: SupportTab;
  /** 탭 이름 뒤에 이어지는 브레드크럼 (공지 상세 등) */
  crumbs?: { label: string; href?: string }[];
  children: React.ReactNode;
}) {
  const current = SUPPORT_TABS.find((tab) => tab.href === active);

  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb
        items={[
          { label: "홈", href: "/" },
          { label: "고객센터", href: "/support/notice" },
          { label: current?.label ?? "", href: crumbs.length > 0 ? active : undefined },
          ...crumbs,
        ]}
      />

      <section className="flex flex-col gap-8">
        <div className="flex flex-col gap-6">
          <h1 className="text-[24px] font-bold text-ink">고객센터</h1>
          <nav aria-label="고객센터 메뉴" className="flex w-full items-stretch border-b border-line">
            {SUPPORT_TABS.map((tab) => {
              const isActive = tab.href === active;
              return (
                <LocaleLink
                  key={tab.href}
                  href={tab.href}
                  aria-current={isActive ? "page" : undefined}
                  className="flex h-[45px] flex-1 items-center justify-center"
                >
                  <span
                    className={cn(
                      "border-b pb-3 text-[16px] sm:text-[18px]",
                      isActive ? "border-ink font-bold text-ink" : "border-transparent text-muted",
                    )}
                  >
                    {tab.label}
                  </span>
                </LocaleLink>
              );
            })}
          </nav>
        </div>

        {children}
      </section>
    </Container>
  );
}
