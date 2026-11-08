"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BoxField } from "@/components/ui/text-field";
import { adminLogin, type AdminFormState } from "@/features/admin/actions";
import { useLocale } from "@/i18n/locale-context";

export function AdminLoginForm({ next, notice }: { next?: string; notice?: string }) {
  const locale = useLocale();
  const [state, action, pending] = useActionState<AdminFormState, FormData>(adminLogin, {});

  return (
    <form action={action} className="flex w-full flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {next && <input type="hidden" name="next" value={next} />}

      <FormField label="이메일">
        <BoxField name="email" type="email" autoComplete="username" defaultValue={state.email} required />
      </FormField>
      <FormField label="비밀번호">
        <BoxField name="password" type="password" autoComplete="current-password" required />
      </FormField>

      {(state.error || notice) && (
        <p role="alert" className="text-[13px] text-sale">
          {state.error ?? notice}
        </p>
      )}

      <Button type="submit" size="lg" fullWidth disabled={pending}>
        {pending ? "확인 중…" : "로그인"}
      </Button>
    </form>
  );
}
