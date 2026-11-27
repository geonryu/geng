import type { InquiryStatus } from "@/features/support/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * 고객센터 · 상품 Q&A 어드민 조회. 세션 클라이언트로 읽고 RLS 의 is_admin() 정책이
 * 한 번 더 막는다 (notices_admin_read · faqs_admin_read · inquiries_admin_read ·
 * product_questions_admin_read). 반드시 requireAdmin() 을 통과한 화면에서만 부른다.
 */

export type AdminInquiry = {
  id: string;
  memberId: string;
  memberLabel: string;
  orderNo: string | null;
  category: string;
  title: string;
  body: string;
  status: InquiryStatus;
  answerBody: string | null;
  answeredAt: string | null;
  createdAt: string;
};

export async function listAdminInquiries(filter: {
  status?: InquiryStatus;
  category?: string;
  q?: string;
}): Promise<AdminInquiry[]> {
  const supabase = await createClient();
  let query = supabase
    .from("inquiries")
    .select("id, member_id, order_no, category, title, body, status, answer_body, answered_at, created_at");
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.category) query = query.eq("category", filter.category);
  if (filter.q) query = query.or(`title.ilike.%${likeSafe(filter.q)}%,order_no.ilike.%${likeSafe(filter.q)}%`);

  // 답변대기를 오래된 순으로 먼저 — 처리 순서가 곧 정렬이다.
  const { data } = await query.order("status", { ascending: false }).order("created_at", { ascending: true }).limit(200);
  const rows = (data ?? []) as {
    id: string;
    member_id: string;
    order_no: string | null;
    category: string;
    title: string;
    body: string;
    status: InquiryStatus;
    answer_body: string | null;
    answered_at: string | null;
    created_at: string;
  }[];

  // members 는 RLS 에 관리자 읽기 정책이 없다. 화면이 requireAdmin("support") 를 통과한 뒤라
  // 이름 · 아이디만 service role 로 붙인다 (쓰기 없음).
  const ids = [...new Set(rows.map((row) => row.member_id))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: members } = await createAdminClient().from("members").select("id, name, login_id").in("id", ids);
    for (const member of (members ?? []) as { id: string; name: string; login_id: string }[]) {
      names.set(member.id, `${member.name} (${member.login_id})`);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    memberId: row.member_id,
    memberLabel: names.get(row.member_id) ?? "(탈퇴 회원)",
    orderNo: row.order_no,
    category: row.category,
    title: row.title,
    body: row.body,
    status: row.status,
    answerBody: row.answer_body,
    answeredAt: row.answered_at,
    createdAt: row.created_at,
  }));
}

export async function countPendingInquiries(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase.from("inquiries").select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

export type AdminNotice = {
  id: string;
  title: string;
  body: string;
  isPinned: boolean;
  isPublished: boolean;
  publishedAt: string | null;
  updatedAt: string;
};

export async function listAdminNotices(): Promise<AdminNotice[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notices")
    .select("id, title, body, is_pinned, is_published, published_at, updated_at")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);

  return ((data ?? []) as {
    id: string;
    title: string;
    body: string;
    is_pinned: boolean;
    is_published: boolean;
    published_at: string | null;
    updated_at: string;
  }[]).map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    isPinned: row.is_pinned,
    isPublished: row.is_published,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  }));
}

export type AdminFaq = {
  id: string;
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
  isPublished: boolean;
  updatedAt: string;
};

export async function listAdminFaqs(category?: string): Promise<AdminFaq[]> {
  const supabase = await createClient();
  let query = supabase.from("faqs").select("id, category, question, answer, sort_order, is_published, updated_at");
  if (category) query = query.eq("category", category);
  const { data } = await query.order("category").order("sort_order").order("created_at").limit(500);

  return ((data ?? []) as {
    id: string;
    category: string;
    question: string;
    answer: string;
    sort_order: number;
    is_published: boolean;
    updated_at: string;
  }[]).map((row) => ({
    id: row.id,
    category: row.category,
    question: row.question,
    answer: row.answer,
    sortOrder: row.sort_order,
    isPublished: row.is_published,
    updatedAt: row.updated_at,
  }));
}

export type AdminProductQuestion = {
  id: string;
  productName: string;
  productSlug: string | null;
  status: "pending" | "answered";
  secret: boolean;
  title: string;
  author: string;
  body: string | null;
  answerBody: string[] | null;
  answeredAt: string | null;
  createdAt: string;
};

export async function listAdminProductQuestions(filter: {
  status?: "pending" | "answered";
  q?: string;
}): Promise<AdminProductQuestion[]> {
  const supabase = await createClient();
  let query = supabase
    .from("product_questions")
    .select("id, status, secret, title, author, body, answer_body, answered_at, created_at, product:products(name, slug)");
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.q) query = query.ilike("title", `%${likeSafe(filter.q)}%`);

  // question_status enum 순서는 pending < answered — 대기 건을 오래된 순으로 먼저.
  const { data } = await query.order("status", { ascending: true }).order("created_at", { ascending: true }).limit(200);

  return ((data ?? []) as unknown as {
    id: string;
    status: "pending" | "answered";
    secret: boolean;
    title: string;
    author: string;
    body: string | null;
    answer_body: string[] | null;
    answered_at: string | null;
    created_at: string;
    product: { name: string; slug: string } | null;
  }[]).map((row) => ({
    id: row.id,
    productName: row.product?.name ?? "(삭제된 상품)",
    productSlug: row.product?.slug ?? null,
    status: row.status,
    secret: row.secret,
    title: row.title,
    author: row.author,
    body: row.body,
    answerBody: row.answer_body,
    answeredAt: row.answered_at,
    createdAt: row.created_at,
  }));
}

/** PostgREST or() 필터 문자열을 깨뜨리는 글자(, ( ) * %)를 걷어낸다. */
function likeSafe(value: string) {
  return value.replace(/[,()*%\\]/g, " ").trim().slice(0, 50);
}
