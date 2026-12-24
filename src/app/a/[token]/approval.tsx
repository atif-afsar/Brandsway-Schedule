"use client";

import { Check, CircleCheck, CircleSlash, ExternalLink, MessageSquareText, RefreshCw, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { without } from "@/components/app/form";
import { FormError } from "@/components/app/form-error";
import { TypeMark } from "@/components/posts/parts";
import { titleOf } from "@/components/posts/title";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextAreaField } from "@/components/ui/field";
import { api, ApiError, messageOf } from "@/lib/api";
import type { ApprovalItem, ApprovalView } from "@/lib/approvals";
import { dayName } from "@/lib/dates";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

type Asking = { posts: ApprovalItem[]; decision: "approved" | "changes_needed" };
const NAME = "approval-name";

export function Approval({ token, view }: { token: string; view: Extract<ApprovalView, { state: "open" }> }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [asking, setAsking] = useState<Asking>();
  const [busy, setBusy] = useState<string>();
  const waiting = view.posts.filter((post) => post.state === "open");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser remembers the name, and the server cannot know it
    setName(localStorage.getItem(NAME) ?? "");
  }, []);

  async function answer({ posts, decision }: Asking, who: string, comment = "") {
    await api("POST", "/api/approve", { token, posts: posts.map((post) => post.id), decision, name: who, comment });
    localStorage.setItem(NAME, who);
    setName(who);
    setAsking(undefined);
    toast.success(decision === "approved" ? (posts.length > 1 ? `${posts.length} posts approved` : "Approved") : "Your changes were sent");
    router.refresh();
  }
  async function approve(post: ApprovalItem) {
    if (!name) return setAsking({ posts: [post], decision: "approved" });
    setBusy(post.id);
    try {
      await answer({ posts: [post], decision: "approved" }, name);
    } catch (error) {
      toast.error(messageOf(error));
      router.refresh();
    }
    setBusy(undefined);
  }

  return (
    <div className="min-h-dvh pb-28">
      <header className="border-b bg-surface">
        <div className="mx-auto max-w-xl px-4 py-5">
          <p className="font-semibold text-ink-soft">{view.agency}</p>
          <h1 className="mt-3 text-3xl leading-tight font-bold tracking-tight">
            {waiting.length ? `${waiting.length} ${waiting.length === 1 ? "post" : "posts"} for your approval` : "Nothing left to approve"}
          </h1>
          <p className="mt-1 text-lg text-ink-soft">
            {waiting.length ? `For ${view.client}` : `Thank you. ${view.agency} can see your answers.`}
          </p>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-5">
        <ul className="space-y-5">
          {view.posts.map((post) => (
            <li key={post.id}>
              <article aria-label={titleOf(post)} className="overflow-hidden rounded-3xl border bg-surface">
                {post.preview && (
                  // The picture is private to this link, so the image optimiser cannot fetch it.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/a/${token}/preview/${post.id}`} alt={`Preview of ${titleOf(post)}`} className="max-h-[36rem] min-h-40 w-full border-b bg-sunken object-contain" />
                )}
                <div className="p-4 sm:p-5">
                  <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-ink-soft">
                    <TypeMark type={post.type} />
                    <span aria-hidden>{text.postTypes[post.type].one}</span>
                    <span aria-hidden>·</span> Goes live {dayName(post.date)}
                  </p>
                  {post.topic && <h2 className="mt-1 text-xl leading-snug font-bold break-words">{post.topic}</h2>}
                  {post.caption && <Caption>{post.caption}</Caption>}
                  {!post.preview && !post.link && !post.caption && <p className="mt-2 text-ink-soft">See the WhatsApp message for the files.</p>}
                  {post.link && (
                    <Button asChild look="plain" className="mt-4 min-h-12 w-full">
                      <a href={post.link} target="_blank" rel="noopener noreferrer">
                        {post.type === "reel" ? "Watch the video" : "Open the file"} <ExternalLink aria-hidden />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    </Button>
                  )}
                  {post.state === "open" ? (
                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <Button look="plain" className="min-h-12 px-2" disabled={Boolean(busy)} onClick={() => setAsking({ posts: [post], decision: "changes_needed" })}>
                        Request changes
                      </Button>
                      <Button look="whatsapp" className="min-h-12" busy={busy === post.id} disabled={Boolean(busy)} onClick={() => approve(post)}>
                        {busy !== post.id && <Check aria-hidden />} Approve
                      </Button>
                    </div>
                  ) : (
                    <Outcome post={post} agency={view.agency} />
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
        {name && (
          <p className="mt-6 flex flex-wrap items-center justify-center gap-x-1 text-[15px] text-ink-soft">
            Answering as <strong className="font-semibold text-ink">{name}</strong>
            <Button look="quiet" className="px-2 text-[15px] underline underline-offset-4" onClick={() => (localStorage.removeItem(NAME), setName(""))}>
              Not you?
            </Button>
          </p>
        )}
      </main>
      {waiting.length > 1 && (
        <div className="fixed inset-x-0 bottom-0 border-t bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button className="mx-auto flex min-h-12 w-full max-w-xl" disabled={Boolean(busy)} onClick={() => setAsking({ posts: waiting, decision: "approved" })}>
            Approve all {waiting.length}
          </Button>
        </div>
      )}
      {asking && <AnswerDialog asking={asking} name={name} onAnswer={answer} onClose={() => setAsking(undefined)} onStale={(message) => (setAsking(undefined), toast.error(message), router.refresh())} />}
    </div>
  );
}

function Caption({ children }: { children: string }) {
  const long = children.length > 280 || children.split("\n").length > 6;
  const [open, setOpen] = useState(!long);
  return (
    <>
      <p className={cn("mt-2 break-words whitespace-pre-wrap", !open && "line-clamp-6")}>{children}</p>
      {long && (
        <Button look="quiet" className="-ml-3 px-3" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Read the full caption"}
        </Button>
      )}
    </>
  );
}

function Outcome({ post, agency }: { post: ApprovalItem; agency: string }) {
  const [Icon, colour, title, note]: [LucideIcon, string, string, string | null] =
    post.state === "approved"
      ? [CircleCheck, "bg-green-wash text-green", post.who ? `Approved by ${post.who}` : "Already approved", null]
      : post.state === "changes_needed"
        ? [MessageSquareText, "bg-amber-wash text-amber", `${post.who} asked for changes`, post.comment]
        : post.state === "cancelled"
          ? [CircleSlash, "bg-ground text-ink-soft", "No longer needed", `${agency} has cancelled this post.`]
          : [RefreshCw, "bg-blue-wash text-blue", "A newer version is coming", `${agency} is changing this post and will send you a new link.`];
  return (
    <div className={cn("mt-4 flex gap-3 rounded-2xl p-4", colour)}>
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {note && <p className="break-words whitespace-pre-wrap text-ink">{note}</p>}
      </div>
    </div>
  );
}

type DialogProps = {
  asking: Asking;
  name: string;
  onAnswer: (asking: Asking, name: string, comment: string) => Promise<void>;
  onClose: () => void;
  onStale: (message: string) => void;
};
function AnswerDialog({ asking, name, onAnswer, onClose, onStale }: DialogProps) {
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string>();
  const changes = asking.decision === "changes_needed";
  const count = asking.posts.length;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const who = String(form.get("name") ?? name).trim();
    const comment = String(form.get("comment") ?? "").trim();
    const missing = { ...(!who && { name: "Enter your name" }), ...(changes && !comment && { comment: "Say what needs to change" }) };
    setFields(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await onAnswer(asking, who, comment);
    } catch (error) {
      // The page is out of date, so show what it says now.
      if (error instanceof ApiError && ["ALREADY_ANSWERED", "OUTDATED", "APPROVAL_ENDED"].includes(error.code)) return onStale(error.message);
      if (error instanceof ApiError) setFields(error.fields);
      setProblem(messageOf(error));
    }
    setBusy(false);
  }
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={changes ? "What should change?" : count > 1 ? `Approve all ${count} posts?` : "Approve this post"}
      description={changes || count > 1 ? undefined : titleOf(asking.posts[0])}
    >
      <form onSubmit={onSubmit} onChange={(event) => setFields((all) => without(all, event))} noValidate className="mt-5 space-y-5">
        {changes && <TextAreaField label="Your changes" name="comment" rows={4} maxLength={4000} autoFocus error={fields.comment} />}
        {!name && <Field label="Your name" name="name" autoComplete="name" maxLength={80} autoFocus={!changes} hint="So the team knows who answered. You only enter it once." error={fields.name} />}
        <FormError>{problem}</FormError>
        <Button type="submit" look={changes ? "primary" : "whatsapp"} busy={busy} className="min-h-12 w-full">
          {changes ? "Send changes" : count > 1 ? `Approve all ${count}` : "Approve"}
        </Button>
      </form>
    </Dialog>
  );
}
