import { z } from "zod";
import type { PostType } from "./cycles";

export type ApprovalItem = {
  id: string;
  type: PostType;
  topic: string | null;
  date: string;
  caption: string | null;
  preview: boolean;
  link: string | null;
  state: "open" | "approved" | "changes_needed" | "outdated" | "cancelled";
  /** The name given with the answer on this link. */
  who: string | null;
  comment: string | null;
};
export type ApprovalView =
  | { state: "unknown" }
  | { state: "expired" | "revoked"; agency: string }
  | { state: "open"; agency: string; client: string; posts: ApprovalItem[] };

export type SentLink = {
  id: string;
  by: string;
  at: string;
  expires: string;
  revoked: boolean;
};

export type NewLink = { id: string; url: string; client: string; group: string | null; /** Posts with no preview, link or caption. */ empty: number };

/** PRD section 8. The person sending can edit it first. */
export const approvalMessage = (link: Pick<NewLink, "client" | "url">, count: number) =>
  `Hello ${link.client} team,
${count === 1 ? "1 post is" : `${count} posts are`} ready for your approval:
${link.url}

You can approve on the link or reply here.`;

export const sendSchema = z.object({ posts: z.array(z.uuid()).min(1).max(50, "Send 50 posts or fewer at a time") });

const words = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
export const answerSchema = z
  .object({
    token: z.string().max(100),
    posts: z.array(z.uuid()).min(1).max(50),
    decision: z.enum(["approved", "changes_needed"]),
    name: words(80).min(1, "Enter your name"),
    comment: words(4000).default(""),
  })
  .refine((value) => value.decision === "approved" || value.comment, { path: ["comment"], message: "Say what needs to change" });
