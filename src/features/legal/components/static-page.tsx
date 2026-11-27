import { Container } from "@/components/layout/container";
import { Breadcrumb } from "@/components/ui/breadcrumb";

/**
 * 짧은 안내 페이지 공통 틀(회사소개 · 광고/제휴 · 언어 선택) — **Figma 시안 없음**.
 * PolicyView 와 같은 폭 · 브레드크럼 · 24px 제목 위계를 따른다.
 */
export function StaticPage({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <Container className="flex flex-col gap-[50px] py-5 lg:pt-[20px] lg:pb-[100px]">
      <Breadcrumb items={[{ label: "홈", href: "/" }, { label: title }]} />

      <article className="flex max-w-[860px] flex-col gap-10 text-[14px]/[1.7] text-ink">
        <header className="flex flex-col gap-2">
          <h1 className="text-[24px] font-bold">{title}</h1>
          {lead && <p className="text-muted">{lead}</p>}
        </header>
        {children}
      </article>
    </Container>
  );
}
