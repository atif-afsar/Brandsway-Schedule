"use client";

import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/api";
import { PASSWORD_MIN } from "@/lib/schemas";

export function JoinForm({ token, email, invite }: { token: string; email: string; invite: boolean }) {
  const { onSubmit, onChange, busy, error, fields } = useSubmit(async (form) => {
    await api("POST", "/api/auth/join", { token, password: form.get("password") });
    window.location.assign("/");
    await new Promise(() => {});
  });
  return (
    <form onSubmit={onSubmit} onChange={onChange} method="post" noValidate className="space-y-5">
      <Field label="Email" type="email" value={email} readOnly autoComplete="username" hint="You'll sign in with this email." />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        autoFocus
        hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`}
        error={fields.password}
      />
      <FormError>{error}</FormError>
      <Button type="submit" busy={busy} className="min-h-12 w-full">
        {invite ? "Join the team" : "Save password"}
      </Button>
    </form>
  );
}
