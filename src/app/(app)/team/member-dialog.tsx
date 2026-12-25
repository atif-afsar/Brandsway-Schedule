"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/api";
import { LOGINS } from "@/lib/roles";
import type { TeamMember } from "@/lib/schemas";
import { text } from "@/lib/text";
import { LinkShare, type SharedLink } from "./link-share";

/** Invites someone new, or edits an existing person when one is given. */
export function MemberDialog({ person, onClose }: { person?: TeamMember; onClose: () => void }) {
  const router = useRouter();
  const [link, setLink] = useState<SharedLink>();
  const { onSubmit, onChange, busy, error, fields } = useSubmit(async (form) => {
    const body = { ...Object.fromEntries(form), roles: form.getAll("roles") };
    if (person) {
      await api("PATCH", `/api/team/${person.id}`, body);
      toast.success("Changes saved");
      onClose();
    } else {
      const made = await api<Omit<SharedLink, "name">>("POST", "/api/team", body);
      setLink({ ...made, name: String(form.get("fullName")).trim() });
    }
    router.refresh();
  });

  if (link) return <LinkShare link={link} onClose={onClose} />;
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={person ? `Edit ${person.fullName}` : "Invite someone"}
      description={person ? undefined : "You'll get a link to send them on WhatsApp."}
    >
      <form onSubmit={onSubmit} onChange={onChange} noValidate className="mt-6 space-y-5">
        <Field label="Full name" name="fullName" defaultValue={person?.fullName} autoComplete="off" error={fields.fullName} />
        <Field
          label="Email"
          name="email"
          type="email"
          defaultValue={person?.email}
          autoComplete="off"
          autoCapitalize="none"
          hint="They'll sign in with this."
          error={fields.email}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Job title" name="jobTitle" optional defaultValue={person?.jobTitle ?? ""} autoComplete="off" error={fields.jobTitle} />
          <Field label="Phone" name="phone" type="tel" optional defaultValue={person?.phone ?? ""} autoComplete="off" error={fields.phone} />
        </div>
        <fieldset aria-describedby={fields.roles && "roles-note"}>
          <legend className="mb-2 text-[15px] font-semibold">Kind of login</legend>
          {fields.roles && (
            <p id="roles-note" className="mb-2.5 text-sm font-medium text-brand-deep">
              {fields.roles}
            </p>
          )}
          <div className="space-y-2">
            {LOGINS.map((role) => (
              <label
                key={role}
                className="flex cursor-pointer gap-3 rounded-xl border border-line p-3.5 transition-colors hover:border-line-strong has-checked:border-ink has-checked:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="roles"
                  value={role}
                  defaultChecked={role === (person?.roles.includes("owner") ? "owner" : "manager")}
                  className="mt-0.5 size-5 shrink-0 accent-ink focus-visible:outline-none"
                />
                <span className="leading-snug">
                  <span className="block font-semibold">{text.roles[role].name}</span>
                  <span className="text-[15px] text-ink-soft">{text.roles[role].can}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <FormError>{error}</FormError>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button look="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            {person ? "Save changes" : "Create invite link"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
