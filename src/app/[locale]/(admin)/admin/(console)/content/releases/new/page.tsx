import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { LocaleLink } from "@/components/ui/locale-link";
import { requireAdmin } from "@/features/admin/auth";
import { ReleaseForm } from "@/features/content/components/admin/release-form";

export const metadata: Metadata = { title: "새 릴리즈 카드" };

export default async function AdminReleaseNewPage() {
  await requireAdmin("content");

  return (
    <>
      <AdminPageHeader
        section="콘텐츠 · 릴리즈 스트립"
        title="새 카드"
        actions={
          <LocaleLink href="/admin/content/releases" className={buttonClass({ tone: "outline", size: "sm" })}>
            목록
          </LocaleLink>
        }
      />
      <ReleaseForm />
    </>
  );
}
