import { cache } from "react";

import type { Faq, MemberInquiry, Notice, NoticeSummary } from "@/features/support/types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 고객센터 조회 — 세션 클라이언트 + RLS.
 * 공지 · FAQ 는 게시된 것만(notices_public_read · faqs_public_read),
 * 1:1 문의는 본인 것만(inquiries_select_own) 읽힌다.
 * 마이그레이션 전(테이블 없음)에는 빈 목록으로 떨어진다.
 */

export const NOTICE_PAGE_SIZE = 15;

const NOTICE_COLUMNS = "id, title, is_pinned, published_at, created_at";

type NoticeRow = {
  id: string;
  title: string;
  is_pinned: boolean;
  published_at: string | null;
  created_at: string;
  body?: string;
};

function toNoticeSummary(row: NoticeRow): NoticeSummary {
  return {
    id: row.id,
    title: row.title,
    isPinned: row.is_pinned,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

/** 공지 목록 — 고정 공지는 쪽과 상관없이 맨 위에 모두, 나머지는 게시일 역순으로 쪽을 나눈다. */
export const listNotices = cache(
  async (page: number): Promise<{ pinned: NoticeSummary[]; items: NoticeSummary[]; total: number }> => {
    const empty = { pinned: [], items: [], total: 0 };
    if (!hasSupabaseEnv()) return empty;

    const supabase = await createClient();
    const from = (Math.max(1, page) - 1) * NOTICE_PAGE_SIZE;
    const [pinned, rest] = await Promise.all([
      supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("is_published", true)
        .eq("is_pinned", true)
        .order("published_at", { ascending: false, nullsFirst: false }),
      supabase
        .from("notices")
        .select(NOTICE_COLUMNS, { count: "exact" })
        .eq("is_published", true)
        .eq("is_pinned", false)
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(from, from + NOTICE_PAGE_SIZE - 1),
    ]);

    if (pinned.error && rest.error) return empty;
    return {
      pinned: ((pinned.data ?? []) as NoticeRow[]).map(toNoticeSummary),
      items: ((rest.data ?? []) as NoticeRow[]).map(toNoticeSummary),
      total: rest.count ?? 0,
    };
  },
);

export const getNotice = cache(async (id: string): Promise<Notice | null> => {
  if (!hasSupabaseEnv() || !/^[0-9a-f-]{36}$/i.test(id)) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("notices")
    .select(`${NOTICE_COLUMNS}, body`)
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();

  if (!data) return null;
  const row = data as NoticeRow;
  return { ...toNoticeSummary(row), body: row.body ?? "" };
});

export const listFaqs = cache(async (): Promise<Faq[]> => {
  if (!hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("faqs")
    .select("id, category, question, answer")
    .eq("is_published", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  return (data ?? []) as Faq[];
});

export const listMemberInquiries = cache(async (memberId: string): Promise<MemberInquiry[]> => {
  if (!hasSupabaseEnv()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("inquiries")
    .select("id, order_no, category, title, body, status, answer_body, answered_at, created_at")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false })
    .limit(100);

  return ((data ?? []) as {
    id: string;
    order_no: string | null;
    category: string;
    title: string;
    body: string;
    status: "pending" | "answered";
    answer_body: string | null;
    answered_at: string | null;
    created_at: string;
  }[]).map((row) => ({
    id: row.id,
    orderNo: row.order_no,
    category: row.category,
    title: row.title,
    body: row.body,
    status: row.status,
    answerBody: row.answer_body,
    answeredAt: row.answered_at,
    createdAt: row.created_at,
  }));
});

/** 문의에 붙일 수 있는 본인 주문 — 결제 전 만료 건은 뺀다. */
export const listInquiryOrders = cache(
  async (memberId: string): Promise<{ orderNo: string; orderName: string; createdAt: string }[]> => {
    if (!hasSupabaseEnv()) return [];

    const supabase = await createClient();
    const { data } = await supabase
      .from("orders")
      .select("order_no, order_name, created_at")
      .eq("member_id", memberId)
      .neq("status", "expired")
      .order("created_at", { ascending: false })
      .limit(50);

    return ((data ?? []) as { order_no: string; order_name: string; created_at: string }[]).map((row) => ({
      orderNo: row.order_no,
      orderName: row.order_name,
      createdAt: row.created_at,
    }));
  },
);
