"use client";

import { Check, Copy, LoaderCircle, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { announceChange } from "@/components/app/live";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextAreaField } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import { approvalMessage, type NewLink } from "@/lib/approvals";

type Props = {
  ids: string[];
  onClose: () => void;
  onDone?: () => void;
  /** Records the posts as sent without a link, for when the files went out by hand. */
  onByHand?: () => void;
};

const switchOff = (id: string) => void api("POST", `/api/approvals/${id}/revoke`).then(announceChange, () => {});

/** Makes one approval link for the chosen posts, opens WhatsApp, then asks whether it was really sent. */
export function SendDialog({ ids, onClose, onDone, onByHand }: Props) {
  const [link, setLink] = useState<NewLink>();
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);
  const closed = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<NewLink>("POST", "/api/approvals", { posts: ids }).then(
      (made) => {
        // The window was closed before the link was ready, so nobody will use it.
        if (closed.current) return switchOff(made.id);
        setLink(made);
        setMessage(approvalMessage(made, ids.length));
      },
      (error) => setProblem(messageOf(error)),
    );
  }, [ids]);

  function close() {
    closed.current = true;
    // A link that never left this screen is switched off. One that was opened or copied may already be with the client.
    if (link && !asked && !copied) switchOff(link.id);
    onClose();
  }
  async function confirm() {
    setBusy(true);
    try {
      const { changed } = await api<{ changed: number }>("POST", `/api/approvals/${link!.id}/sent`);
      if (changed) toast.warning(`${changed === 1 ? "1 post" : `${changed} posts`} changed before you sent the link. Check and send again.`);
      else toast.success("Sent to client");
      onDone?.();
      onClose();
    } catch (error) {
      setProblem(messageOf(error));
    }
    announceChange();
    setBusy(false);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the message and copy it by hand.");
    }
  }

  const missing = link && !message.includes(link.url);
  if (asked)
    return (
      <Dialog open onOpenChange={close} title="Did you send it?" description={`Choose Yes only after the message is in ${link?.client}'s WhatsApp group.`}>
        <div className="mt-6 space-y-2.5">
          <FormError>{problem}</FormError>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button className="sm:order-last" busy={busy} onClick={confirm}>
              Yes, sent
            </Button>
            <Button look="plain" disabled={busy} onClick={() => setAsked(false)}>
              Not yet
            </Button>
          </div>
        </div>
      </Dialog>
    );
  return (
    <Dialog
      open
      onOpenChange={close}
      title={ids.length > 1 ? `Send ${ids.length} posts to client` : "Send to client"}
      description={link && (link.group ? `In WhatsApp, choose the group “${link.group}”.` : `In WhatsApp, choose ${link.client}'s group.`)}
    >
      <div className="mt-5 space-y-4">
        {link ? (
          <>
            {link.empty > 0 && (
              <p className="rounded-2xl bg-amber-wash px-4 py-3 font-medium">
                {ids.length === 1 ? "This post has" : link.empty === 1 ? "1 post has" : `${link.empty} posts have`} no preview, link or caption yet. The client will see only the topic and date.
              </p>
            )}
            <TextAreaField
              label="Message"
              rows={8}
              value={message}
              onChange={(event) => (setMessage(event.target.value), setCopied(false))}
              hint="The link works for 14 days and shows only these posts."
              error={missing ? "The approval link is missing from the message." : undefined}
            />
            {missing ? (
              <Button className="w-full" onClick={() => setMessage(approvalMessage(link, ids.length))}>
                Put the message back
              </Button>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Button asChild look="whatsapp">
                  <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" onClick={() => setAsked(true)}>
                    <MessageCircle aria-hidden /> Open WhatsApp
                  </a>
                </Button>
                <Button look="plain" onClick={copy}>
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                  <span aria-live="polite">{copied ? "Copied" : "Copy message"}</span>
                </Button>
              </div>
            )}
            {copied && (
              <Button look="plain" className="w-full" onClick={() => setAsked(true)}>
                I&rsquo;ve pasted it in WhatsApp
              </Button>
            )}
          </>
        ) : problem ? (
          <FormError>{problem}</FormError>
        ) : (
          <p role="status" className="flex items-center justify-center gap-2.5 py-14 text-ink-soft">
            <LoaderCircle className="size-5 animate-spin" aria-hidden /> Making the link
          </p>
        )}
        {onByHand && (
          <Button look="quiet" className="w-full whitespace-normal" onClick={() => (close(), onByHand())}>
            Already sent without a link? Mark as sent
          </Button>
        )}
      </div>
    </Dialog>
  );
}
