import { Clock, Link2Off } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { text } from "@/lib/text";
import { viewLink } from "@/server/approvals";
import { overLimit } from "@/server/limit";
import { Approval } from "./approval";

export const metadata: Metadata = { title: { absolute: "Posts for your approval" } };

export default async function ApprovalPage({ params }: PageProps<"/a/[token]">) {
  const { token } = await params;
  const ip = (await headers()).get("x-real-ip");
  if (overLimit(`approval:${ip}`, 120)) return <Closed title="Too many visits" body={text.errors.SLOW_DOWN} />;
  const view = await viewLink(token);
  if (view.state === "open") return <Approval token={token} view={view} />;
  if (view.state === "expired")
    return <Closed agency={view.agency} title="This link has expired" body={`Approval links work for 14 days. Ask ${view.agency} to send you a new one.`} />;
  if (view.state === "revoked")
    return <Closed agency={view.agency} title="This link was turned off" body={`Ask ${view.agency} to send you the latest one.`} />;
  return <Closed title="This link doesn’t work" body="Part of it may be missing. Open it again from the WhatsApp message, or ask for a new one." />;
}

function Closed({ agency, title, body }: { agency?: string; title: string; body: string }) {
  const Icon = agency ? Clock : Link2Off;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10 text-center">
      {agency && <p className="mb-6 font-semibold text-ink-soft">{agency}</p>}
      <Icon className="mx-auto mb-4 size-10 text-ink-faint" aria-hidden />
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-lg text-ink-soft text-balance">{body}</p>
    </main>
  );
}
