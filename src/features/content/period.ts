/**
 * 콘텐츠 노출 기간 유틸 — 배너 · 릴리즈 스트립 공통.
 * 어드민 입력(datetime-local)은 한국 시간(KST)으로 해석한다 (src/lib/utils/kst.ts 와 같은 기준).
 */
import type { StatusTone } from "@/components/ui/status-badge";

const KST_INPUT = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** ISO → datetime-local 값 "2026-11-08T14:05" (KST). 값이 없으면 "". */
export function toKstInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return KST_INPUT.format(new Date(iso)).replace(" ", "T");
}

/** datetime-local 값(KST) → ISO. 빈 값이면 null, 형식이 틀리면 undefined. */
export function fromKstInput(value: string): string | null | undefined {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}:00+09:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

type Period = { starts_at: string | null; ends_at: string | null };

/** starts_at <= now < ends_at (비어 있으면 그쪽은 제한 없음). */
export function isWithinPeriod(row: Period, now = Date.now()): boolean {
  if (row.starts_at && new Date(row.starts_at).getTime() > now) return false;
  if (row.ends_at && new Date(row.ends_at).getTime() <= now) return false;
  return true;
}

/** 어드민 목록의 노출 상태 배지. 실제로 스토어에 보이는지(활성 + 기간)를 한 단어로. */
export function exposureStatus(row: Period & { is_active: boolean }, now = Date.now()): { label: string; tone: StatusTone } {
  if (!row.is_active) return { label: "미노출", tone: "disabled" };
  if (row.starts_at && new Date(row.starts_at).getTime() > now) return { label: "노출 예정", tone: "neutral" };
  if (row.ends_at && new Date(row.ends_at).getTime() <= now) return { label: "기간 종료", tone: "attention" };
  return { label: "노출 중", tone: "active" };
}
