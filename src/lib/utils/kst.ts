/**
 * 한국 시간(KST) 날짜 유틸. 어드민의 날짜 입력·표시는 모두 KST 기준이다.
 * 서버 타임존(UTC)과 상관없이 같은 결과를 내도록 Intl 만 쓴다.
 */
const DATE = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });
const DATETIME = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const TIME = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-11-08" */
export function kstDate(date: Date = new Date()) {
  return DATE.format(date);
}

/** "2026. 11. 08. 14:05" */
export function kstDateTime(value: string | Date) {
  return DATETIME.format(new Date(value));
}

/** "14:05" */
export function kstTime(value: string | Date) {
  return TIME.format(new Date(value));
}

/** KST 하루의 시작 시각(ISO). "2026-11-08" → 2026-11-07T15:00:00.000Z */
export function kstDayStart(day: string) {
  return new Date(`${day}T00:00:00+09:00`).toISOString();
}

/** day 에 n일 더한 "YYYY-MM-DD" */
export function addDays(day: string, n: number) {
  const date = new Date(`${day}T12:00:00+09:00`);
  date.setUTCDate(date.getUTCDate() + n);
  return kstDate(date);
}

export function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
