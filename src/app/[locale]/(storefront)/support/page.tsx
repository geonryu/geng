import { redirect } from "next/navigation";

import { localePath } from "@/i18n/server";

/** 고객센터 첫 화면은 공지사항이다. */
export default async function SupportIndexPage() {
  redirect(await localePath("/support/notice"));
}
