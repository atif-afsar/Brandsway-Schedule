import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { Avatar } from "@/components/app/person";
import { ROLES } from "@/lib/roles";
import { text } from "@/lib/text";
import { requireMember } from "@/server/session";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const member = await requireMember();
  return (
    <>
      <PageHeader title="Your account" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-4">
            <Avatar name={member.fullName} className="size-14 text-lg" />
            <div className="min-w-0 leading-snug">
              <h2 className="truncate text-xl font-bold">{member.fullName}</h2>
              <p className="truncate text-ink-soft">{member.email}</p>
            </div>
          </div>
          <h3 className="mt-7 mb-3 font-semibold">What you can do</h3>
          <ul className="space-y-3">
            {ROLES.filter((role) => member.roles.includes(role)).map((role) => (
              <li key={role} className="rounded-xl bg-sunken px-4 py-3">
                <p className="font-semibold">{text.roles[role].name}</p>
                <p className="text-[15px] text-ink-soft">{text.roles[role].can}</p>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-[15px] text-ink-faint">To change your name, email or role, ask your agency owner.</p>
        </section>
        <section className="rounded-3xl border bg-surface p-6 sm:p-8">
          <h2 className="text-xl font-bold">Change password</h2>
          <p className="mt-0.5 mb-6 text-ink-soft">This signs you out on your other devices.</p>
          <PasswordForm email={member.email} />
        </section>
      </div>
    </>
  );
}
