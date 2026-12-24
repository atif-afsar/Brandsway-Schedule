import type { PageKey, Role } from "./roles";
import type { PostStatus } from "./status";

/** Shared wording lives here, so another language can be added later. */
export const text = {
  product: "Schedule",

  roles: {
    owner: { name: "Owner", can: "Sees everything, including payments. Manages the team and renewals." },
    manager: { name: "Social manager", can: "Plans, assigns and approves content for every client. Can't see prices." },
    hr: { name: "HR", can: "Manages clients, prices and payments. Can't see post content." },
    creator: { name: "Creator", can: "Works on the posts assigned to them. Can't see anyone else's." },
  } satisfies Record<Role, { name: string; can: string }>,

  pages: {
    dashboard: "Dashboard",
    content: "Content",
    tasks: "My tasks",
    clients: "Clients",
    payments: "Payments",
    import: "Import",
    team: "Team",
  } satisfies Record<PageKey, string>,

  /** Shown on pages that arrive in a later phase. Removed as each one is built. */
  upcoming: {
    dashboard: "Every client's content, approvals, month end and payments on one screen.",
    content: "Every client's posts as a table, a calendar or a board.",
    tasks: "The posts assigned to you, with what needs doing first at the top.",
    clients: "Each client's package, monthly cycle and contacts.",
    payments: "What each client was charged, what they paid and what is still due.",
    import: "Bring in the existing content and payment sheets, with a preview before anything is saved.",
  } satisfies Partial<Record<PageKey, string>>,

  status: {
    idea: "Idea",
    in_progress: "In progress",
    internal_review: "Internal review",
    sent_to_client: "Sent to client",
    changes_needed: "Changes needed",
    approved: "Approved",
    posted: "Posted",
    cancelled: "Cancelled",
  } satisfies Record<PostStatus, string>,

  errors: {
    FORBIDDEN: "You don't have permission to do that.",
    SIGNED_OUT: "You've been signed out. Sign in again to continue.",
    NOT_FOUND: "That person is no longer on the list. Refresh the page.",
    BAD_LOGIN: "That email and password don't match. Check both and try again.",
    TOO_MANY_ATTEMPTS: "Too many attempts. Wait 15 minutes, then try again.",
    LINK_EXPIRED: "This link has expired or was already used. Ask the owner for a new one.",
    EMAIL_TAKEN: "Someone on the team already uses this email.",
    ROLE_REQUIRED: "Choose at least one role.",
    LAST_OWNER: "The agency needs at least one owner. Make someone else an owner first.",
    CANNOT_DEACTIVATE_SELF: "You can't deactivate your own account.",
    NOT_ACTIVE: "This account is deactivated. Reactivate it first.",
    CHECK_FIELDS: "Check the highlighted fields.",
    UNKNOWN: "Something went wrong on our side. Try again.",
    OFFLINE: "Couldn't reach the server. Check your internet and try again.",
  },
} as const;

export type ErrorCode = keyof typeof text.errors;
export const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(text.errors, code);
