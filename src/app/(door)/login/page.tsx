import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/roles";
import { currentMember } from "@/server/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const member = await currentMember();
  if (member) redirect(homeFor(member.roles));
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
      <p className="mt-1 mb-8 text-ink-soft">Use the email your agency owner added.</p>
      <LoginForm />
      <p className="mt-8 text-[15px] text-ink-faint">
        Forgot your password? Ask your agency owner for a reset link.
      </p>
    </>
  );
}
