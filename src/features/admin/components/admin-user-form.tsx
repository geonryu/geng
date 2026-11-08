"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { BoxField } from "@/components/ui/text-field";
import { createAdminUser, type AdminFormState } from "@/features/admin/actions";
import { ROLE_LABEL } from "@/features/admin/permissions";

/** 관리자 추가 (ADM-CONF-002). 초기 비밀번호는 전달 후 본인이 바꾸도록 안내한다. */
export function AdminUserForm() {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(createAdminUser, {});

  return (
    <form action={action} className="grid gap-4 rounded-field border border-line p-5 md:grid-cols-[1fr_1fr_160px_1fr_auto] md:items-end">
      <FormField label="이메일" required>
        <BoxField name="email" type="email" required />
      </FormField>
      <FormField label="이름" required>
        <BoxField name="name" required />
      </FormField>
      <FormField label="역할" required>
        <SelectField name="role" defaultValue="operator">
          {Object.entries(ROLE_LABEL).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
      </FormField>
      <FormField label="초기 비밀번호 (10자 이상)" required>
        <BoxField name="password" type="password" autoComplete="new-password" minLength={10} required />
      </FormField>
      <Button type="submit" size="md" disabled={pending}>
        {pending ? "추가 중…" : "추가"}
      </Button>
      {(state.error || state.message) && (
        <p className={`md:col-span-5 text-[13px] ${state.error ? "text-sale" : "text-ink"}`}>{state.error ?? state.message}</p>
      )}
    </form>
  );
}
