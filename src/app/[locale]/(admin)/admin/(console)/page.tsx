import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { getDashboard } from "@/features/admin/queries";
import { OWN_CHANNEL, SALES_CHANNELS, channelLabel } from "@/features/orders/channels";
import { transitionLabel } from "@/features/scheduling/types";
import { kstDate, kstTime } from "@/lib/utils/kst";
import { formatWon } from "@/lib/utils/price";

export const metadata: Metadata = { title: "대시보드" };

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

function dayLabel(day: string) {
  const date = new Date(`${day}T12:00:00+09:00`);
  return `${Number(day.slice(5, 7))}.${Number(day.slice(8))} (${WEEKDAY[date.getUTCDay()]})`;
}

/** 조회 실패(null)는 "—", 0 은 0 — 둘을 섞지 않는다. */
function num(value: number | null) {
  return value === null ? "—" : formatWon(value);
}

/**
 * 대시보드 (IA: ADM-001). 위에서부터 "지금 처리할 일 → 오늘 주문 → 앞으로의 예약" 순서.
 * 숫자만 보여주지 않고 각 줄이 처리 화면으로 바로 이어진다.
 */
export default async function AdminDashboardPage() {
  const admin = await requireAdmin("dashboard");
  const d = await getDashboard();

  const todos = [
    { label: "채널 반영 실패", hint: "최근 7일 · 재고 push", value: d.failedSyncs, unit: "건", href: "/admin/channels/errors" },
    { label: "예약 실행 실패", hint: "최근 7일 · 일부 실패 포함", value: d.failedSchedules, unit: "건", href: "/admin/channels/errors" },
    { label: "CSV 업로드 실패", hint: "최근 7일", value: d.failedJobs, unit: "건", href: "/admin/channels/errors" },
    { label: "재고 부족 SKU", hint: "기준 수량 이하", value: d.lowStock, unit: "개", href: "/admin/inventory?low=1" },
    { label: "오늘 남은 예약", hint: "지금 이후", value: d.pendingToday, unit: "건", href: "/admin/schedules" },
  ];
  const maxDay = Math.max(1, ...d.byDay.map((day) => day.count));
  const maxChannel = Math.max(1, ...d.byChannel.values());

  return (
    <>
      <AdminPageHeader section="대시보드" title={`${dayLabel(d.today)} 운영 현황`} description={`${admin.name}님, 처리할 항목부터 확인하세요.`} />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* 처리할 일 */}
        <section className="flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-ink">처리할 일</h2>
          <ul className="flex flex-col rounded-field border border-line">
            {todos.map((todo) => {
              const active = (todo.value ?? 0) > 0;
              return (
                <li key={todo.label} className="border-b border-line last:border-b-0">
                  <LocaleLink href={todo.href} className="flex items-center gap-4 px-5 py-4 hover:bg-surface-soft">
                    <span className="flex flex-1 flex-col">
                      <span className="text-[14px] text-ink">{todo.label}</span>
                      <span className="text-[12px] text-muted">{todo.hint}</span>
                    </span>
                    <span className={active ? "text-[20px] font-bold text-ink" : "text-[20px] text-muted"}>
                      {num(todo.value)}
                      <span className="ml-[2px] text-[13px] font-normal">{todo.unit}</span>
                    </span>
                    <span aria-hidden="true" className="text-[13px] text-muted">
                      ›
                    </span>
                  </LocaleLink>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 주문 */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[16px] font-bold text-ink">주문</h2>
            <LocaleLink href="/admin/orders" className="text-[13px] text-muted hover:text-ink">
              통합 주문 보기 ›
            </LocaleLink>
          </div>
          <div className="grid grid-cols-3 divide-x divide-line rounded-field border border-line">
            <Figure label="오늘 주문" value={num(d.todayOrderCount)} unit="건" />
            <Figure label="오늘 주문금액 (원화)" value={num(d.todayOrderAmount)} unit="원" />
            <Figure label="최근 7일" value={num(d.weekOrderCount)} unit="건" />
          </div>

          {/* 7일 주문 수 — 단일 계열 막대. 값은 막대 위에 직접 적는다. */}
          <figure className="flex flex-col gap-2 rounded-field border border-line p-5">
            <figcaption className="text-[13px] text-muted">일별 주문 수 (전 채널)</figcaption>
            <div className="flex h-[140px] items-end gap-[2px]" role="img" aria-label={d.byDay.map((x) => `${dayLabel(x.day)} ${x.count}건`).join(", ")}>
              {d.byDay.map((day) => (
                <div key={day.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(day.day)} · ${day.count}건`}>
                  <span className="text-[12px] text-ink">{day.count}</span>
                  <span
                    className={day.day === d.today ? "w-full max-w-10 rounded-t-[4px] bg-ink" : "w-full max-w-10 rounded-t-[4px] bg-muted/40"}
                    style={{ height: `${(day.count / maxDay) * 100}px` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-[2px] border-t border-line pt-2">
              {d.byDay.map((day) => (
                <span key={day.day} className="flex-1 text-center text-[11px] text-muted">
                  {dayLabel(day.day)}
                </span>
              ))}
            </div>
          </figure>

          {/* 채널별 — 가로 막대 + 숫자 */}
          <div className="flex flex-col gap-3 rounded-field border border-line p-5">
            <p className="text-[13px] text-muted">채널별 최근 7일 주문</p>
            {[OWN_CHANNEL, ...SALES_CHANNELS].map((channel) => {
              const value = d.byChannel.get(channel.id) ?? 0;
              return (
                <div key={channel.id} className="grid grid-cols-[88px_1fr_48px] items-center gap-3 text-[13px]">
                  <span className="text-ink">{channel.label}</span>
                  <span className="h-2 rounded-r-[4px] bg-surface-soft">
                    <span className="block h-2 rounded-r-[4px] bg-ink" style={{ width: `${(value / maxChannel) * 100}%` }} />
                  </span>
                  <span className="text-right text-ink">{value}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 다음 예약 */}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[16px] font-bold text-ink">다음 예약</h2>
          <LocaleLink href="/admin/schedules" className="text-[13px] text-muted hover:text-ink">
            예약 캘린더 ›
          </LocaleLink>
        </div>
        {d.upcoming.length === 0 ? (
          <p className="rounded-field border border-line px-5 py-8 text-center text-[14px] text-muted">대기 중인 예약이 없습니다.</p>
        ) : (
          <ul className="flex flex-col rounded-field border border-line">
            {d.upcoming.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3 text-[14px] last:border-b-0">
                <span className="w-[130px] text-muted">
                  {dayLabel(kstDate(new Date(item.runAt)))} {kstTime(item.runAt)}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink">{item.name}</span>
                <StatusBadge tone="neutral">
                  {item.targetType === "banner"
                    ? item.bannerActive
                      ? "배너 노출"
                      : "배너 내림"
                    : transitionLabel(item.productStatus)}
                </StatusBadge>
                <span className="w-[160px] truncate text-[12px] text-muted">
                  {item.channels.length ? item.channels.map(channelLabel).join(" · ") : "자사몰만"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Figure({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="flex flex-col gap-1 px-5 py-4">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="text-[22px] font-bold text-ink">
        {value}
        {value !== "—" && <span className="ml-[2px] text-[13px] font-normal">{unit}</span>}
      </span>
    </div>
  );
}
