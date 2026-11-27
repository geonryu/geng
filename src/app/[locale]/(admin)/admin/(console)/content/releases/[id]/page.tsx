import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { Button, buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { deleteRelease } from "@/features/content/actions";
import { getAdminRelease } from "@/features/content/admin-queries";
import { ReleaseForm } from "@/features/content/components/admin/release-form";
import { exposureStatus } from "@/features/content/period";

export const metadata: Metadata = { title: "릴리즈 카드 수정" };

export default async function AdminReleaseEditPage(props: PageProps<"/[locale]/admin/content/releases/[id]">) {
  await requireAdmin("content");
  const { locale, id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const item = await getAdminRelease(id);
  if (!item) notFound();
  const status = exposureStatus(item);

  return (
    <>
      <AdminPageHeader
        section="콘텐츠 · 릴리즈 스트립"
        title="카드 수정"
        description={`${item.label} — ${item.title}`}
        actions={
          <>
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <LocaleLink href="/admin/content/releases" className={buttonClass({ tone: "outline", size: "sm" })}>
              목록
            </LocaleLink>
          </>
        }
      />

      <ReleaseForm item={item} />

      <form action={deleteRelease} className="flex items-center justify-between gap-4 rounded-field border border-line px-5 py-4">
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="locale" value={locale} />
        <p className="text-[13px] text-muted">잠시 내리려면 삭제 대신 ‘스토어에 노출’을 끄세요.</p>
        <Button type="submit" size="sm" tone="outline">
          카드 삭제
        </Button>
      </form>
    </>
  );
}
