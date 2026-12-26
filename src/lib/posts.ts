import { z } from "zod";
import type { SentLink } from "./approvals";
import { PLATFORMS, type Platform } from "./clients";
import { POST_TYPES, type PostType } from "./cycles";
import { addDays, isDate } from "./dates";
import { POST_STATUSES, type PostStatus } from "./status";

export type PostRow = {
  id: string;
  clientId: string;
  clientName: string;
  clientLogo: string | null;
  type: PostType;
  topic: string | null;
  date: string;
  dueDate: string | null;
  assigneeId: string | null;
  /** Without an assignee, the name written in the old sheet. */
  assigneeName: string | null;
  status: PostStatus;
  /** When the status last changed. */
  since: string;
  liveUrl: string | null;
  /** The finished design, usually in Google Drive. */
  assetUrl: string | null;
  /** Sent back when saving, to notice changes made by someone else. */
  seen: string;
};

export type PostDetail = PostRow & {
  caption: string | null;
  platforms: Platform[];
  cycle: { start: string; end: string };
  driveFolder: string | null;
  version: VersionView | null;
  versions: VersionView[];
  /** Approval links that include this post. Managers only. */
  links: SentLink[];
  comments: { id: string; who: string; fromClient: boolean; body: string; at: string }[];
  history: { id: string; who: string; action: string; old: Record<string, unknown> | null; new: Record<string, unknown> | null; at: string }[];
};
export type VersionView = { id: string; number: number; preview: string | null; assetUrl: string | null; caption: string | null; who: string; at: string };
export type Person = { id: string; name: string };
/** `from` is the first day of the client's first month, and `to` the day after their last one. */
export type ClientOption = { id: string; name: string; from: string | null; to: string | null };

export const isDone = (status: PostStatus) => status === "posted" || status === "cancelled";

/** PRD section 5.4. Worked out from the dates every time, never stored. */
export function flagOf(post: Pick<PostRow, "date" | "status" | "since">, today: string): "late" | "risk" | "waiting" | null {
  if (!isDone(post.status) && post.date < today) return "late";
  if (!isDone(post.status) && post.status !== "approved" && post.date <= addDays(today, 2)) return "risk";
  if (post.status === "sent_to_client" && Date.now() - Date.parse(post.since) > 24 * 60 * 60 * 1000) return "waiting";
  return null;
}

type Step = { to: PostStatus; label: string };
/** The natural next move first. The database checks the same rules. */
const STEPS: Record<PostStatus, { creator?: Step; manager: Step[] }> = {
  idea: { creator: { to: "in_progress", label: "Start" }, manager: [{ to: "in_progress", label: "Start" }] },
  in_progress: { creator: { to: "internal_review", label: "Ready" }, manager: [{ to: "internal_review", label: "Ready" }] },
  internal_review: {
    manager: [
      { to: "sent_to_client", label: "Send to client" },
      { to: "changes_needed", label: "Changes needed" },
    ],
  },
  sent_to_client: {
    manager: [
      { to: "approved", label: "Approved" },
      { to: "changes_needed", label: "Changes needed" },
    ],
  },
  changes_needed: {
    creator: { to: "in_progress", label: "Start changes" },
    manager: [{ to: "in_progress", label: "Start changes" }],
  },
  approved: { manager: [{ to: "posted", label: "Mark as posted" }] },
  posted: { manager: [] },
  cancelled: { manager: [] },
};
export function stepsFor(status: PostStatus, manages: boolean): Step[] {
  const { creator, manager } = STEPS[status];
  return manages ? manager : creator ? [creator] : [];
}
/** The button on a post. Managers finish late work in one tap; everything else takes its natural next step. */
export function nextStep(post: Pick<PostRow, "status" | "date">, manages: boolean, today: string): Step | undefined {
  const skips = post.status === "idea" || post.status === "in_progress" || post.status === "changes_needed";
  return manages && skips && post.date < today ? STEPS.approved.manager[0] : stepsFor(post.status, manages)[0];
}
export const canMove = (from: PostStatus, to: PostStatus, manages: boolean) =>
  from !== to && (manages || STEPS[from].creator?.to === to);

/** Sections of My tasks, in the order they need attention. Each post appears once. */
export const TASK_SECTIONS = ["changes", "late", "today", "week", "later", "review"] as const;
export type TaskSection = (typeof TASK_SECTIONS)[number];
export function sectionOf(post: PostRow, today: string): TaskSection | null {
  if (isDone(post.status) || post.status === "approved") return null;
  if (post.status === "changes_needed") return "changes";
  if (post.status === "internal_review" || post.status === "sent_to_client") return "review";
  if (post.date < today) return "late";
  if (post.date === today) return "today";
  return post.date <= addDays(today, 7) ? "week" : "later";
}

const id = z.uuid();
const date = z.string().refine(isDate, "Choose a date");
const words = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .nullable()
    .transform((value) => value || null);
const webAddress = z
  .string()
  .trim()
  .max(1000)
  .nullable()
  .transform((value) => value || null)
  .refine((value) => {
    if (!value) return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Paste the full link, starting with https://");

export const newPostSchema = z.object({
  clientId: z.uuid("Choose a client"),
  type: z.enum(POST_TYPES),
  date,
  topic: words(200),
  assigneeId: id.nullable(),
});

const fields = {
  type: z.enum(POST_TYPES),
  topic: words(200),
  caption: words(5000),
  platforms: z.array(z.enum(PLATFORMS)),
  date,
  dueDate: date.nullable(),
  assigneeId: id.nullable(),
  /** A name that is not in the team, as typed under "Created by". */
  madeBy: words(120),
  liveUrl: webAddress,
};
export const editPostSchema = z.object({
  change: z.object(fields).partial(),
  seen: z.string().max(40),
  confirm: z.boolean().default(false),
});
export type PostChange = z.input<typeof editPostSchema>["change"];

export const statusSchema = z.object({
  from: z.enum(POST_STATUSES),
  to: z.enum(POST_STATUSES),
  comment: words(4000).default(null),
  liveUrl: webAddress.default(null),
});
export type StatusChange = Omit<z.input<typeof statusSchema>, "from">;
export const commentSchema = z.object({ body: z.string().trim().min(1, "Write a comment first").max(4000, "Keep this under 4000 characters") });
export const linkSchema = z.object({ assetUrl: webAddress, confirm: z.boolean().default(false) });
export const bulkSchema = z.object({
  ids: z.array(id).min(1).max(200, "Choose 200 posts or fewer"),
  change: z.union([
    z.strictObject({ assigneeId: id.nullable() }),
    z.strictObject({ date }),
    z.strictObject({ status: z.enum(POST_STATUSES), comment: words(4000).default(null) }),
  ]),
});
export const planSchema = z.object({
  posts: z
    .array(z.object({ id, seen: z.string().max(40), topic: z.string().trim().min(1).max(200), assigneeId: id.optional() }))
    .min(1)
    .max(200, "Choose 200 posts or fewer"),
});
export type BulkChange = z.input<typeof bulkSchema>["change"];
