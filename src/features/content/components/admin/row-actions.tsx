import { Button } from "@/components/ui/button";

type FormAction = (formData: FormData) => Promise<void>;

/**
 * 목록 줄의 순서 바꾸기(▲ ▼). 서버 액션 폼이라 JS 없이도 동작한다.
 * hidden 은 대상 식별 값(id, bannerId+productId 등)이다.
 */
export function MoveButtons({
  action,
  hidden,
  first,
  last,
}: {
  action: FormAction;
  hidden: Record<string, string>;
  first: boolean;
  last: boolean;
}) {
  return (
    <form action={action} className="flex gap-1">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" name="direction" value="up" size="sm" tone="outline" disabled={first} aria-label="위로">
        ▲
      </Button>
      <Button type="submit" name="direction" value="down" size="sm" tone="outline" disabled={last} aria-label="아래로">
        ▼
      </Button>
    </form>
  );
}

/** 단일 버튼 서버 액션 폼 — 노출 켜기/끄기, 빼기, 추가 등. */
export function ActionButton({
  action,
  hidden,
  label,
  tone = "outline",
}: {
  action: FormAction;
  hidden: Record<string, string>;
  label: string;
  tone?: "solid" | "outline" | "outline-strong";
}) {
  return (
    <form action={action}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" size="sm" tone={tone}>
        {label}
      </Button>
    </form>
  );
}
