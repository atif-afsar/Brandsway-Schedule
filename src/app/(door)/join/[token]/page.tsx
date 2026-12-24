import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { text } from "@/lib/text";
import { asVisitor } from "@/server/db";
import { hashToken } from "@/server/passwords";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Set your password" };

export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const [link] = await asVisitor((db) =>
    db<{ kind: "invite" | "reset"; full_name: string; email: string; agency_name: string }>(
      "select * from app.link_info($1)",
      [hashToken(token)],
    ),
  );
  if (!link) {
    return (
      <>
        <h1 className="text-3xl font-bold tracking-tight">This link no longer works</h1>
        <p className="mt-2 mb-8 text-ink-soft">{text.errors.LINK_EXPIRED}</p>
        <Button asChild look="plain" className="min-h-12">
          <a href="/login">Go to sign in</a>
        </Button>
      </>
    );
  }
  const invite = link.kind === "invite";
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">
        {invite ? `Welcome, ${link.full_name.split(" ")[0]}` : "Choose a new password"}
      </h1>
      <p className="mt-1 mb-8 text-ink-soft">
        {invite ? `Set a password to join ${link.agency_name}.` : "This signs you out on all your other devices."}
      </p>
      <JoinForm token={token} email={link.email} invite={invite} />
    </>
  );
}
