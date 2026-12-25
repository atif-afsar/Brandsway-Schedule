"use client";

import { ExternalLink, ImagePlus, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { announceChange, useOnChange } from "@/components/app/live";
import { Avatar } from "@/components/app/person";
import { Button, buttonStyle } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputStyle, SelectField, TextAreaField } from "@/components/ui/field";
import { api, ApiError, messageOf } from "@/lib/api";
import { MAX_IMAGE_BYTES, PLATFORMS, type Platform } from "@/lib/clients";
import { POST_TYPES, type PostType } from "@/lib/cycles";
import { dayName, formatMoment } from "@/lib/dates";
import { stepsFor, type Person, type PostDetail } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { PostHistory } from "./history";
import { DateButton, Flag, StatusMenu } from "./parts";
import { SendDialog } from "./send-dialog";
import { usePosts } from "./use-posts";

type Props = { id: string; initial?: PostDetail; manages: boolean; people: Person[]; now: string };

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t py-5">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
        <h3 className="text-lg font-bold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-faint">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex min-h-11 max-w-full items-center gap-1.5 font-semibold text-blue underline-offset-4 hover:underline"
  >
    <span className="truncate">{children}</span>
    <ExternalLink className="size-4 shrink-0" aria-hidden />
    <span className="sr-only">(opens in a new tab)</span>
  </a>
);

/** A link that saves with its own button, so a half-pasted address is never stored. */
function LinkForm({ label, value, hint, onSave }: { label: string; value: string | null; hint?: string; onSave: (value: string | null) => void }) {
  const [typed, setTyped] = useState(value ?? "");
  const [error, setError] = useState<string>();
  const next = typed.trim() || null;
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (next && !/^https:\/\/\S+\.\S+/.test(next)) return setError("Paste the full link, starting with https://");
    onSave(next);
  }
  return (
    <form onSubmit={onSubmit} noValidate className="flex items-start gap-2">
      <Field
        className="min-w-0 flex-1"
        label={label}
        type="url"
        placeholder="https://"
        value={typed}
        hint={hint}
        error={error}
        onChange={(event) => (setTyped(event.target.value), setError(undefined))}
      />
      {next !== value && (
        <Button type="submit" className="mt-7.5 min-h-12">
          Save
        </Button>
      )}
    </form>
  );
}

export function PostPanel({ id, initial, manages, people, now }: Props) {
  const [detail, setDetail] = useState(initial);
  const [problem, setProblem] = useState<string>();
  const [platforms, setPlatforms] = useState<Platform[]>();
  const [draft, setDraft] = useState<{ value: string; base: string | null }>();
  const [asking, setAsking] = useState<() => void>();
  const [busy, setBusy] = useState<"preview" | "caption" | "comment">();
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const fileId = useId();
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const { post } = await api<{ post: PostDetail }>("GET", `/api/posts/${id}`);
      if (mine !== turn.current) return;
      setDetail(post);
      setPlatforms(undefined);
      setProblem(undefined);
    } catch (error) {
      if (mine !== turn.current) return;
      // Someone may have given the post to another person. Otherwise keep showing what we have.
      if (error instanceof ApiError && error.code === "NOT_FOUND") setDetail(undefined);
      setProblem(messageOf(error));
    }
  }, [id]);
  const hasInitial = Boolean(initial);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set only after the server answers
    if (!hasInitial) void load();
  }, [load, hasInitial]);
  useOnChange(load);

  const rows = useMemo(() => (detail ? [detail] : []), [detail]);
  const { posts, actions, dialog } = usePosts(rows);
  if (!detail || !posts[0]) {
    return problem ? (
      <div className="py-10 text-center">
        <p className="mb-4 text-ink-soft">{problem}</p>
        <Button look="plain" onClick={load}>
          Try again
        </Button>
      </div>
    ) : (
      <p role="status" className="flex items-center justify-center gap-2.5 py-20 text-ink-soft">
        <LoaderCircle className="size-5 animate-spin" aria-hidden /> Opening post
      </p>
    );
  }
  const post = posts[0];
  const shownPlatforms = platforms ?? detail.platforms;
  const locked = !manages && (post.status === "posted" || post.status === "cancelled");
  const steps = stepsFor(post.status, manages);

  /** Runs a save. If the client has already seen the post, asks before sending it back for a check. */
  async function save(kind: typeof busy, work: (confirm: boolean) => Promise<unknown>, done: string, confirm = false): Promise<void> {
    setBusy(kind);
    try {
      await work(confirm);
      toast.success(done);
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.code === "NEEDS_RECHECK") setAsking(() => () => void save(kind, work, done, true));
      else toast.error(messageOf(error));
    }
    announceChange();
    setBusy(undefined);
  }

  const conflict = draft && draft.base !== detail.caption;
  function saveCaption(event: FormEvent) {
    event.preventDefault();
    if (!draft || conflict) return;
    const caption = draft.value.trim() || null;
    const seen = post.seen;
    void save(
      "caption",
      async (confirm) => {
        await api("PATCH", `/api/posts/${id}`, { change: { caption }, seen, confirm });
        setDraft(undefined);
      },
      "Caption saved",
    );
  }

  function upload(file?: File) {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) return void toast.error(text.errors.BAD_IMAGE);
    void save("preview", (confirm) => api("POST", `/api/posts/${id}/preview${confirm ? "?confirm=yes" : ""}`, file), "Preview saved");
  }

  function sendComment(event: FormEvent) {
    event.preventDefault();
    if (!comment.trim()) return;
    void save(
      "comment",
      async () => {
        await api("POST", `/api/posts/${id}/comments`, { body: comment });
        setComment("");
      },
      "Comment added",
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 pb-1">
        <StatusMenu post={post} manages={manages} actions={actions} />
        <Flag post={post} now={now} />
      </div>
      {steps.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1 pb-5">
          {steps.map((step, index) => (
            <Button key={step.to} look={index ? "plain" : "primary"} className="max-sm:flex-1" onClick={() => actions.move(post, step.to)}>
              {step.label}
            </Button>
          ))}
          {manages && post.status === "sent_to_client" && (
            <Button look="quiet" className="max-sm:w-full" onClick={() => setSending(true)}>
              Send again
            </Button>
          )}
        </div>
      )}

      <Section title="Creative">
        {detail.version?.preview ? (
          // Private pictures go through our own permission check, so the image optimiser cannot fetch them.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={detail.version.preview} alt={`Preview, version ${detail.version.number}`} className="mb-4 max-h-[28rem] w-full rounded-2xl border bg-ground object-contain" />
        ) : (
          <p className="mb-4 text-ink-soft">No preview picture yet.</p>
        )}
        {!locked && (
          <div className="mb-5">
            <input
              id={fileId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="peer sr-only"
              disabled={busy === "preview"}
              onChange={(event) => {
                upload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <label
              htmlFor={fileId}
              className={cn(buttonStyle({ look: "plain" }), "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2", busy === "preview" && "opacity-55")}
            >
              {busy === "preview" ? <LoaderCircle className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
              {detail.version?.preview ? "Replace preview" : "Add preview"}
            </label>
          </div>
        )}
        {locked ? (
          detail.version?.assetUrl && <Out href={detail.version.assetUrl}>Open in Drive</Out>
        ) : (
          <>
            <LinkForm
              key={detail.version?.assetUrl}
              label="Google Drive link"
              value={detail.version?.assetUrl ?? null}
              hint='In Drive, share it as "Anyone with the link". Otherwise the client can’t open it.'
              onSave={(assetUrl) => save(undefined, (confirm) => api("POST", `/api/posts/${id}/link`, { assetUrl, confirm }), "Link saved")}
            />
            <div className="flex flex-wrap gap-x-5">
              {detail.version?.assetUrl && <Out href={detail.version.assetUrl}>Open link</Out>}
              {detail.driveFolder && <Out href={detail.driveFolder}>{post.clientName} folder</Out>}
            </div>
          </>
        )}
      </Section>

      {manages && detail.links.length > 0 && (
        <Section title="Client approval">
          <ul className="space-y-3">
            {detail.links.map((link) => {
              const works = !link.revoked && Date.parse(link.expires) > openedAt;
              return (
                <li key={link.id} className="flex items-center justify-between gap-3">
                  <p className="min-w-0 leading-snug">
                    <span className="block font-medium">Link by {link.by}</span>
                    <span className="block text-sm text-ink-faint">
                      {formatMoment(link.at)}. {link.revoked ? "Turned off" : `${works ? "Works until" : "Expired"} ${formatMoment(link.expires)}`}
                    </span>
                  </p>
                  {works && (
                    <Button look="plain" onClick={() => save(undefined, () => api("POST", `/api/approvals/${link.id}/revoke`), "Link turned off")}>
                      Turn off
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section title="Caption">
        {locked ? (
          <p className="whitespace-pre-wrap">{detail.caption ?? <span className="text-ink-soft">No caption.</span>}</p>
        ) : (
          <form onSubmit={saveCaption}>
            <textarea
              aria-label="Caption"
              rows={5}
              maxLength={5000}
              placeholder="Write the caption"
              value={draft?.value ?? detail.caption ?? ""}
              onChange={(event) => setDraft({ value: event.target.value, base: draft ? draft.base : detail.caption })}
              className={cn(inputStyle, "field-sizing-content h-auto max-h-96 min-h-32 py-3 leading-relaxed")}
            />
            {conflict ? (
              <div role="alert" className="mt-2 rounded-2xl bg-amber-wash p-4">
                <p className="font-semibold">Someone else changed this caption while you were writing. It now says:</p>
                <p className="mt-1 mb-3 whitespace-pre-wrap">{detail.caption ?? "(empty)"}</p>
                <div className="flex flex-wrap gap-2">
                  <Button look="plain" onClick={() => setDraft(undefined)}>
                    Use theirs
                  </Button>
                  <Button look="plain" onClick={() => setDraft({ value: draft.value, base: detail.caption })}>
                    Keep mine
                  </Button>
                </div>
              </div>
            ) : (
              draft &&
              draft.value.trim() !== (detail.caption ?? "") && (
                <div className="mt-2 flex gap-2">
                  <Button type="submit" busy={busy === "caption"}>
                    Save caption
                  </Button>
                  <Button look="quiet" onClick={() => setDraft(undefined)}>
                    Undo
                  </Button>
                </div>
              )
            )}
          </form>
        )}
      </Section>

      <Section title="Details">
        {manages ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              key={post.topic}
              className="sm:col-span-2"
              label="Topic"
              maxLength={200}
              defaultValue={post.topic ?? ""}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
              onBlur={(event) => {
                const topic = event.target.value.trim() || null;
                if (topic !== post.topic) actions.change(post, { topic }, { topic });
              }}
            />
            <SelectField
              label="Type"
              value={post.type}
              onChange={(event) => actions.change(post, { type: event.target.value as PostType }, { type: event.target.value as PostType })}
            >
              {POST_TYPES.map((type) => (
                <option key={type} value={type}>
                  {text.postTypes[type].one}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Assigned to"
              value={post.assigneeId ?? ""}
              onChange={(event) => {
                const assigneeId = event.target.value || null;
                actions.change(post, { assigneeId }, { assigneeId, assigneeName: people.find((person) => person.id === assigneeId)?.name ?? null });
              }}
            >
              <option value="">{(!post.assigneeId && post.assigneeName) || "Unassigned"}</option>
              {post.assigneeId && !people.some((person) => person.id === post.assigneeId) && <option value={post.assigneeId}>{post.assigneeName}</option>}
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </SelectField>
            <div>
              <p className="mb-1.5 text-[15px] font-semibold">Publish date</p>
              <DateButton value={post.date} label="Publish date" className={cn(inputStyle, "min-w-40")} onPick={(date) => actions.change(post, { date }, { date })} />
            </div>
            <div>
              <p className="mb-1.5 text-[15px] font-semibold">Internal due date</p>
              <span className="flex flex-wrap items-center gap-1">
                <DateButton
                  value={post.dueDate}
                  label="Internal due date"
                  className={cn(inputStyle, "min-w-40")}
                  onPick={(dueDate) => actions.change(post, { dueDate }, { dueDate })}
                />
                {post.dueDate && (
                  <Button look="quiet" onClick={() => actions.change(post, { dueDate: null }, { dueDate: null })}>
                    Clear<span className="sr-only"> internal due date</span>
                  </Button>
                )}
              </span>
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-[15px] font-semibold">Platforms</legend>
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((platform) => (
                  <label
                    key={platform}
                    className="flex min-h-11 cursor-pointer items-center rounded-full border bg-surface px-4 font-medium text-ink-soft has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={shownPlatforms.includes(platform)}
                      onChange={(event) => {
                        const next = PLATFORMS.filter((item) => (item === platform ? event.target.checked : shownPlatforms.includes(item)));
                        setPlatforms(next);
                        actions.change(post, { platforms: next });
                      }}
                    />
                    {text.platforms[platform]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="sm:col-span-2">
              <LinkForm
                key={post.liveUrl}
                label="Live link"
                value={post.liveUrl}
                hint="The published post, once it is up."
                onSave={(liveUrl) => actions.change(post, { liveUrl }, { liveUrl })}
              />
              {post.liveUrl && <Out href={post.liveUrl}>Open live post</Out>}
            </div>
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-4">
            <Fact label="Publish date">{dayName(post.date)}</Fact>
            <Fact label="Finish by">{post.dueDate ? dayName(post.dueDate) : "Not set"}</Fact>
            <Fact label="Type">{text.postTypes[post.type].one}</Fact>
            <Fact label="Platforms">{detail.platforms.map((platform) => text.platforms[platform]).join(", ") || "Not set"}</Fact>
            {post.liveUrl && (
              <Fact label="Live post">
                <Out href={post.liveUrl}>Open</Out>
              </Fact>
            )}
          </dl>
        )}
      </Section>

      <Section title="Comments" aside={<span className="text-sm text-ink-faint">Only your team sees these</span>}>
        <ul className="space-y-4">
          {detail.comments.map((item) => (
            <li key={item.id} className="flex gap-3">
              <Avatar name={item.who} className="size-9 text-[13px]" />
              <div className="min-w-0">
                <p className="leading-tight">
                  <strong className="font-semibold">{item.who}</strong>
                  {item.fromClient && <span className="text-ink-soft"> (client)</span>}{" "}
                  <time dateTime={item.at} className="text-sm text-ink-faint">
                    {formatMoment(item.at)}
                  </time>
                </p>
                <p className="mt-0.5 break-words whitespace-pre-wrap">{item.body}</p>
              </div>
            </li>
          ))}
        </ul>
        <form onSubmit={sendComment} className={cn(detail.comments.length > 0 && "mt-5")}>
          <TextAreaField label="Add a comment" rows={2} maxLength={4000} value={comment} onChange={(event) => setComment(event.target.value)} />
          <Button type="submit" look="plain" className="mt-2" busy={busy === "comment"} disabled={!comment.trim()}>
            Add comment
          </Button>
        </form>
      </Section>

      {detail.versions.length > 0 && (
        <Section title="Versions">
          <ul className="space-y-3">
            {detail.versions.map((version) => (
              <li key={version.id} className="flex items-start gap-3 rounded-2xl border p-3">
                {version.preview && (
                  <a href={version.preview} target="_blank" rel="noreferrer" aria-label={`Open the version ${version.number} preview`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={version.preview} alt="" loading="lazy" className="size-16 rounded-lg border object-cover" />
                  </a>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    Version {version.number}
                    {version.id === detail.version?.id && <span className="font-normal text-ink-soft"> (current)</span>}
                  </p>
                  <p className="text-sm text-ink-faint">
                    {version.who}, {formatMoment(version.at)}
                  </p>
                  {version.caption && <p className="mt-1 line-clamp-2 text-[15px] break-words text-ink-soft">{version.caption}</p>}
                  {version.assetUrl && <Out href={version.assetUrl}>Drive link</Out>}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {detail.history.length > 0 && (
        <Section title="History">
          <PostHistory entries={detail.history} />
        </Section>
      )}
      {dialog}
      {sending && <SendDialog ids={[id]} onClose={() => setSending(false)} />}
      {asking && (
        <Dialog
          open
          onOpenChange={() => setAsking(undefined)}
          title="Send this back for a check?"
          description={`This post is ${post.status === "approved" ? "approved" : "with the client"}. If you change it now, it goes back to internal review and needs approval again.`}
        >
          <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button look="plain" onClick={() => setAsking(undefined)}>
              Leave it as it is
            </Button>
            <Button
              onClick={() => {
                asking();
                setAsking(undefined);
              }}
            >
              Change it
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
