"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export type SharedLink = { kind: "invite" | "reset"; url: string; name: string };

export function LinkShare({ link, onClose }: { link: SharedLink; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const invite = link.kind === "invite";
  const first = link.name.split(/\s+/)[0];
  const message = invite
    ? `Hi ${first}, here is your link to join BrandsWay Schedule. It works for 7 days:\n${link.url}`
    : `Hi ${first}, here is your link to set a new BrandsWay Schedule password. It works for 24 hours:\n${link.url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={invite ? `Send ${first} this link` : `Password link for ${first}`}
      description={
        invite
          ? "They'll choose their own password. The link works once and expires in 7 days."
          : "They'll choose a new password. The link works once and expires in 24 hours."
      }
    >
      <input
        readOnly
        value={link.url}
        aria-label="Link"
        onFocus={(event) => event.currentTarget.select()}
        className="mt-6 h-12 w-full rounded-xl border border-line bg-sunken px-3.5 text-[15px] text-ink-soft"
      />
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <Button asChild look="whatsapp">
          <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden /> Send on WhatsApp
          </a>
        </Button>
        <Button look="plain" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </Button>
      </div>
      <p className="mt-5 text-sm text-ink-faint">
        Send it only to {first}: anyone with the link can use it. For safety it won&rsquo;t be shown again, but you can make a new one.
      </p>
    </Dialog>
  );
}
