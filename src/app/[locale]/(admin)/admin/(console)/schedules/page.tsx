import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/layout/admin-page-header";
import { LocaleLink } from "@/components/ui/locale-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdmin } from "@/features/admin/auth";
import { channelLabel } from "@/features/orders/channels";
import { cancelSchedule } from "@/features/scheduling/actions";
import { SchedulePlanner } from "@/features/scheduling/components/schedule-planner";
import { listScheduleTargets, listSchedulesForDay, slotLoad, type ScheduleRow } from "@/features/scheduling/queries";
import { SCHEDULE_STATUS, transitionLabel } from "@/features/scheduling/types";
import { addDays, isDay, kstDate, kstTime } from "@/lib/utils/kst";

export const metadata: Metadata = { title: "예약 캘린더" };

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * 예약 캘린더 (IA: ADM-SCH-001 · 002 · 003). 왼쪽은 하루치 예약을 시각순으로,
 * 오른쪽은 새 예약. 같은 시각에 걸린 예약은 한 줄로 묶어 "동시에 바뀐다"가 보이게 한다.
 */
export default async function AdminSchedulesPage(props: PageProps<"/[locale]/admin/schedules">) {
  await requireAdmin("schedules");
  const sp = await props.searchParams;
  const today = kstDate();
  const day = isDay(sp.day) ? sp.day : today;

  const [rows, targets] = await Promise.all([listSchedulesForDay(day), listScheduleTargets()]);
  const bySlot = new Map<string, ScheduleRow[]>();
  for (const row of rows) {
    const slot = kstTime(row.runAt);
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), row]);
  }
  const weekday = WEEKDAY[new Date(`${day}T12:00:00+09:00`).getUTCDay()];

  return (
    <>
      <AdminPageHeader
        section="상품 · 예약"
        title="예약 캘린더"
        description="정해진 시각에 상품 상태(진열·판매·판매종료·노출종료)와 배너 노출을 바꿉니다. 5분마다 실행됩니다."
      />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_480px]">
        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <LocaleLink href={`/admin/schedules?day=${addDays(day, -1)}`} className="flex h-8 items-center rounded-field border border-line px-3 text-[13px] hover:border-ink">
              ‹ 전날
            </LocaleLink>
            <h2 className="px-2 text-[18px] font-bold text-ink">
              {day} ({weekday})
            </h2>
            <LocaleLink href={`/admin/schedules?day=${addDays(day, 1)}`} className="flex h-8 items-center rounded-field border border-line px-3 text-[13px] hover:border-ink">
              다음날 ›
            </LocaleLink>
            {day !== today && (
              <LocaleLink href="/admin/schedules" className="ml-2 text-[13px] text-muted underline-offset-2 hover:underline">
                오늘
              </LocaleLink>
            )}
            <span className="ml-auto text-[13px] text-muted">{rows.length}건</span>
          </div>

          {rows.length === 0 ? (
            <p className="rounded-field border border-line px-5 py-12 text-center text-[14px] text-muted">이 날 예약이 없습니다.</p>
          ) : (
            <ol className="flex flex-col rounded-field border border-line">
              {[...bySlot.entries()].map(([slot, items]) => (
                <li key={slot} className="grid grid-cols-[72px_1fr] border-b border-line last:border-b-0">
                  <span className="border-r border-line px-4 py-4 text-[16px] font-bold text-ink">{slot}</span>
                  <ul className="flex flex-col divide-y divide-line">
                    {items.map((item) => (
                      <ScheduleItem key={item.id} item={item} />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>

        <SchedulePlanner day={day} products={targets.products} banners={targets.banners} load={slotLoad(rows)} />
      </div>
    </>
  );
}

function ScheduleItem({ item }: { item: ScheduleRow }) {
  const status = SCHEDULE_STATUS[item.status] ?? { label: item.status, tone: "neutral" as const };
  const failures = item.runs.filter((run) => run.status === "failed");

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12px] text-muted">{item.targetType === "product" ? "상품" : "배너"}</span>
        <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{item.targetName}</span>
        <span className="text-[14px] font-bold text-ink">
          → {item.targetType === "product" ? transitionLabel(item.productStatus) : item.bannerActive ? "노출" : "내림"}
        </span>
        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        {item.status === "pending" && (
          <form action={cancelSchedule}>
            <input type="hidden" name="id" value={item.id} />
            <button type="submit" className="text-[12px] text-muted underline-offset-2 hover:text-ink hover:underline">
              취소
            </button>
          </form>
        )}
      </div>
      <p className="text-[12px] text-muted">
        {item.targetType === "product" ? `채널: ${item.channels.length ? item.channels.map(channelLabel).join(" · ") : "자사몰만"}` : "자사몰 배너"}
        {item.memo && ` · ${item.memo}`}
      </p>
      {failures.map((run, index) => (
        <p key={index} className="text-[12px] text-sale">
          {run.channel ? channelLabel(run.channel) : "자사몰"} 실패: {run.message}
        </p>
      ))}
    </li>
  );
}
