import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { toKstInput } from "@/features/content/period";

/** 노출 기간 — 비워 두면 그쪽은 제한 없음. 한국 시간 기준. */
export function PeriodFields({ startsAt, endsAt }: { startsAt?: string | null; endsAt?: string | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="노출 시작 (한국 시간, 비우면 바로)">
        <BoxField type="datetime-local" name="startsAt" step={300} defaultValue={toKstInput(startsAt)} />
      </FormField>
      <FormField label="노출 종료 (한국 시간, 비우면 계속)">
        <BoxField type="datetime-local" name="endsAt" step={300} defaultValue={toKstInput(endsAt)} />
      </FormField>
    </div>
  );
}
