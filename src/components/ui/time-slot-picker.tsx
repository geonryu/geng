"use client";

import { cn } from "@/lib/utils/cn";

/**
 * 예약 시각 선택 — REQ003-03 "최소 5분 단위". 슬롯은 Circle Tab(가이드 node 349:18631)
 * 모양을 빌린다: 활성 ink 배경, 비활성 line 테두리.
 *
 * 같은 시각에 이미 잡힌 예약 수를 보여준다. 카페24 API 가 초당 1건이라
 * 한 시각에 예약이 몰리면 마지막 건은 그만큼 늦게 반영된다 (AGENTS.md §6).
 */
export const SLOT_MINUTES = 5;

/** "HH:MM" 슬롯 목록. from/to 는 포함 범위의 시(hour) */
export function buildSlots(fromHour: number, toHour: number) {
  const slots: string[] = [];
  for (let h = fromHour; h <= toHour; h++) {
    for (let m = 0; m < 60; m += SLOT_MINUTES) {
      slots.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  return slots;
}

export function TimeSlotPicker({
  slots,
  value,
  onChange,
  load = {},
  className,
}: {
  slots: string[];
  value?: string;
  onChange: (slot: string) => void;
  /** 슬롯별 이미 잡힌 예약(채널 API 호출) 수 */
  load?: Record<string, number>;
  className?: string;
}) {
  const selectedLoad = value ? (load[value] ?? 0) : 0;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div role="radiogroup" aria-label="예약 시각" className="flex flex-wrap gap-[6px]">
        {slots.map((slot) => {
          const active = slot === value;
          const busy = (load[slot] ?? 0) > 0;
          return (
            <button
              key={slot}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(slot)}
              className={cn(
                "relative h-8 w-[72px] rounded-pill text-[14px] transition-colors",
                active
                  ? "bg-ink font-medium text-white"
                  : "border border-line bg-white text-ink hover:border-ink",
              )}
            >
              {slot}
              {busy && !active && (
                <span
                  aria-label={`예약 ${load[slot]}건`}
                  className="absolute -top-1 -right-1 size-2 rounded-full bg-sale"
                />
              )}
            </button>
          );
        })}
      </div>
      {value && selectedLoad > 0 && (
        <p className="text-[12px] text-sale">
          {value}에 이미 {selectedLoad}건이 잡혀 있습니다. 채널 API 페이싱(초당 1건)으로
          마지막 건은 약 {selectedLoad + 1}초 뒤 반영됩니다.
        </p>
      )}
    </div>
  );
}
