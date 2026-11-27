import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LocaleLink } from "@/components/ui/locale-link";
import { buttonClass } from "@/components/ui/button";
import { SupportShell } from "@/features/support/components/support-shell";
import { getNotice } from "@/features/support/queries";
import { dotDate } from "@/features/support/types";

export async function generateMetadata(props: PageProps<"/[locale]/support/notice/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const notice = await getNotice(id);
  return { title: `${notice?.title ?? "공지사항"} | Gen.G Online Store` };
}

/** 공지사항 상세 — **Figma 시안 없음**. 본문은 운영자가 쓴 줄바꿈을 그대로 살린다. */
export default async function NoticeDetailPage(props: PageProps<"/[locale]/support/notice/[id]">) {
  const { id } = await props.params;
  const notice = await getNotice(id);
  if (!notice) notFound();

  return (
    <SupportShell active="/support/notice" crumbs={[{ label: notice.title }]}>
      <article className="flex flex-col border-t border-ink">
        <header className="flex flex-col gap-2 border-b border-line px-5 py-5">
          <h2 className="text-[18px] font-bold text-ink">{notice.title}</h2>
          <p className="text-[13px] text-muted">{dotDate(notice.publishedAt ?? notice.createdAt)}</p>
        </header>
        <div className="flex min-h-[200px] flex-col gap-1 border-b border-line px-5 py-8 text-[14px]/[1.8] text-ink">
          {notice.body.split("\n").map((line, index) => (
            <p key={index}>{line || " "}</p>
          ))}
        </div>
      </article>

      <div className="flex justify-center">
        <LocaleLink href="/support/notice" className={buttonClass({ tone: "outline", size: "md", className: "w-full max-w-[300px]" })}>
          목록으로
        </LocaleLink>
      </div>
    </SupportShell>
  );
}
