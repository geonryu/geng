"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/ui/form-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { TimeSlotPicker, buildSlots } from "@/components/ui/time-slot-picker";
import { createSchedule, type ScheduleFormState } from "@/features/scheduling/actions";
import type { PickerOption } from "@/features/scheduling/queries";
import { SALES_CHANNELS } from "@/features/orders/channels";
import {
  SCHEDULE_TARGETS,
  SCHEDULE_TRANSITIONS,
  type ScheduleTargetId,
  type ScheduleTransitionId,
} from "@/features/scheduling/types";

const SLOTS = buildSlots(0, 23);

/**
 * 예약 등록 (IA: ADM-SCH-002). 상품 상태 전환에 배너 노출을 같이 걸면 같은 시각에
 * 한 묶음으로 실행된다. 같은 시각에 이미 잡힌 채널 호출 수(load)를 슬롯에 표시한다.
 */
export function SchedulePlanner({
  day,
  products,
  banners,
  load,
}: {
  day: string;
  products: PickerOption[];
  banners: PickerOption[];
  load: Record<string, number>;
}) {
  const [state, action, pending] = useActionState<ScheduleFormState, FormData>(createSchedule, {});
  const [target, setTarget] = useState<ScheduleTargetId>("product");
  const [transition, setTransition] = useState<ScheduleTransitionId>("on_sale");
  const [slot, setSlot] = useState<string>();
  const [channels, setChannels] = useState<string[]>([]);
  const [bannerActive, setBannerActive] = useState("true");

  const transitionInfo = SCHEDULE_TRANSITIONS.find((item) => item.id === transition);

  return (
    <form action={action} className="flex flex-col gap-6 rounded-field border border-line p-6">
      <h2 className="text-[16px] font-bold text-ink">새 예약</h2>
      <input type="hidden" name="targetType" value={target} />
      <input type="hidden" name="time" value={slot ?? ""} />

      <FormField label="무엇을" required>
        <SegmentedToggle
          size="sm"
          items={SCHEDULE_TARGETS.map((item) => ({ id: item.id, label: item.label }))}
          activeId={target}
          onSelect={(id) => setTarget(id as ScheduleTargetId)}
        />
      </FormField>

      {target === "product" && (
        <>
          <FormField label="상품" required>
            <SelectField name="productId" defaultValue="" required>
              <option value="" disabled>
                상품을 고르세요
              </option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.hint})
                </option>
              ))}
            </SelectField>
          </FormField>

          <FormField label="바꿀 상태" required>
            <input type="hidden" name="productStatus" value={transition} />
            <SegmentedToggle
              size="sm"
              items={SCHEDULE_TRANSITIONS.map((item) => ({ id: item.id, label: item.label }))}
              activeId={transition}
              onSelect={(id) => setTransition(id as ScheduleTransitionId)}
            />
            <p className="text-[13px] text-muted">{transitionInfo?.description}</p>
          </FormField>
        </>
      )}

      <FormField label={target === "product" ? "같이 바꿀 배너 (선택)" : "배너"} required={target === "banner"}>
        <div className="flex gap-2">
          <SelectField name="bannerId" defaultValue="" className="flex-1" required={target === "banner"}>
            <option value="">{target === "product" ? "없음" : "배너를 고르세요"}</option>
            {banners.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} ({b.hint})
              </option>
            ))}
          </SelectField>
          <input type="hidden" name="bannerActive" value={bannerActive} />
          <SegmentedToggle
            size="sm"
            className="max-w-[160px] shrink-0"
            items={[
              { id: "true", label: "노출" },
              { id: "false", label: "내림" },
            ]}
            activeId={bannerActive}
            onSelect={setBannerActive}
          />
        </div>
      </FormField>

      <FormField label="날짜" required>
        <BoxField type="date" name="date" defaultValue={day} className="max-w-[200px]" required />
      </FormField>

      <FormField label="시각 (5분 단위, 한국 시간)" required>
        <div className="max-h-[220px] overflow-y-auto rounded-field border border-line p-3">
          <TimeSlotPicker slots={SLOTS} value={slot} onChange={setSlot} load={load} />
        </div>
      </FormField>

      {target === "product" && (
        <FormField label="함께 반영할 외부 채널 (선택)">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {SALES_CHANNELS.map((channel) => {
              const checked = channels.includes(channel.id);
              return (
                <label key={channel.id} className="flex items-center gap-2 text-[14px] text-ink">
                  <Checkbox
                    name="channels"
                    value={channel.id}
                    checked={checked}
                    onChange={() =>
                      setChannels((ids) => (checked ? ids.filter((id) => id !== channel.id) : [...ids, channel.id]))
                    }
                  />
                  {channel.label}
                </label>
              );
            })}
          </div>
          <p className="text-[12px] text-muted">
            {channels.length === 0
              ? "고르지 않으면 자사몰 상품 상태만 바뀝니다."
              : "자사몰과 함께 고른 채널에도 반영합니다. 카페24는 API 로 바로 바뀌고, 다른 채널은 아직 API 가 없어 실행 기록에 실패로 남으니 그 채널 관리자에서 직접 바꿔 주세요."}
          </p>
        </FormField>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
        {state.error && <p className="text-[13px] text-sale">{state.error}</p>}
        {state.message && <p className="text-[13px] text-ink">{state.message}</p>}
        <Button type="submit" size="lg" disabled={pending || !slot}>
          {pending ? "저장 중…" : slot ? `${slot} 예약 저장` : "시각을 고르세요"}
        </Button>
      </div>
    </form>
  );
}
