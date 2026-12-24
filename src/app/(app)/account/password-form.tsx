"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/api";
import { PASSWORD_MIN } from "@/lib/schemas";

export function PasswordForm({ email }: { email: string }) {
  const [round, setRound] = useState(0);
  const { onSubmit, onChange, busy, error, fields } = useSubmit(async (form) => {
    await api("POST", "/api/account/password", Object.fromEntries(form));
    toast.success("Password changed");
    setRound((value) => value + 1); // Clears both boxes.
  });
  return (
    <form key={round} onSubmit={onSubmit} onChange={onChange} method="post" noValidate className="space-y-5">
      {/* Helps password managers save the new password against the right account. */}
      <input type="hidden" autoComplete="username" value={email} readOnly />
      <Field label="Current password" name="current" type="password" autoComplete="current-password" error={fields.current} />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`}
        error={fields.password}
      />
      <FormError>{error}</FormError>
      <Button type="submit" busy={busy}>
        Change password
      </Button>
    </form>
  );
}
