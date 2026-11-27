"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";

/** 노출 켜기 — Checkbox 가 제어 컴포넌트라 상태를 여기서 들고 있는다. */
export function ActiveCheckbox({ defaultChecked, hint }: { defaultChecked: boolean; hint?: string }) {
  const [checked, setChecked] = useState(defaultChecked);
  return (
    <label className="flex items-start gap-2 text-[14px] text-ink">
      <Checkbox name="isActive" checked={checked} onChange={() => setChecked((v) => !v)} />
      <span className="flex flex-col gap-1">
        <span>스토어에 노출</span>
        {hint && <span className="text-[12px] text-muted">{hint}</span>}
      </span>
    </label>
  );
}
