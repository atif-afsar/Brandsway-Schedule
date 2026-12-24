"use client";

import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/api";

export function LoginForm() {
  const { onSubmit, onChange, busy, error, fields } = useSubmit(async (form) => {
    const { home } = await api<{ home: string }>("POST", "/api/auth/login", Object.fromEntries(form));
    // A full page load clears anything cached for a previous person on this device.
    window.location.assign(home);
    await new Promise(() => {});
  });
  return (
    <form onSubmit={onSubmit} onChange={onChange} method="post" noValidate className="space-y-5">
      <Field label="Email" name="email" type="email" autoComplete="username" autoCapitalize="none" autoFocus error={fields.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" error={fields.password} />
      <FormError>{error}</FormError>
      <Button type="submit" busy={busy} className="min-h-12 w-full">
        Sign in
      </Button>
    </form>
  );
}
