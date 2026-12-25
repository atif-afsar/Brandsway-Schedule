import type { ClientStatus, PaymentMethod, Platform } from "./clients";
import type { PostType } from "./cycles";
import type { PayStatus } from "./payments";
import type { TaskSection } from "./posts";
import type { PageKey, Role } from "./roles";
import type { PostStatus } from "./status";

/** Shared wording lives here, so another language can be added later. */
export const text = {
  product: "Schedule",

  roles: {
    owner: { name: "Owner / Manager", can: "Sees and manages everything: content, clients, payments, renewals and the team." },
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

  postTypes: {
    post: { one: "Post", many: "Posts" },
    reel: { one: "Reel", many: "Reels" },
    carousel: { one: "Carousel", many: "Carousels" },
    story: { one: "Story", many: "Stories" },
    other: { one: "Other", many: "Other" },
  } satisfies Record<PostType, { one: string; many: string }>,

  platforms: {
    instagram: "Instagram",
    facebook: "Facebook",
    youtube: "YouTube",
    linkedin: "LinkedIn",
    x: "X",
    threads: "Threads",
    pinterest: "Pinterest",
    google: "Google Business",
  } satisfies Record<Platform, string>,

  clientStatus: { active: "Active", paused: "Paused", inactive: "Inactive" } satisfies Record<ClientStatus, string>,

  methods: { upi: "UPI", bank: "Bank transfer", cash: "Cash", cheque: "Cheque", other: "Other" } satisfies Record<PaymentMethod, string>,

  payStatus: { overdue: "Overdue", part: "Part paid", due: "Due", unset: "Price not set", paid: "Paid" } satisfies Record<PayStatus, string>,

  status: {
    idea: "Not started",
    in_progress: "In progress",
    internal_review: "Internal review",
    sent_to_client: "Sent to client",
    changes_needed: "Changes needed",
    approved: "Approved",
    posted: "Posted",
    cancelled: "Cancelled",
  } satisfies Record<PostStatus, string>,

  flags: { late: "Late", risk: "At risk", waiting: "Client waiting" },

  tasks: {
    changes: "Changes needed",
    late: "Late",
    today: "Today",
    week: "Next 7 days",
    later: "Later",
    review: "Waiting for review",
  } satisfies Record<TaskSection, string>,

  errors: {
    FORBIDDEN: "You don't have permission to do that.",
    SIGNED_OUT: "You've been signed out. Sign in again to continue.",
    NOT_FOUND: "That's no longer here. Refresh the page.",
    BAD_LOGIN: "That email and password don't match. Check both and try again.",
    TOO_MANY_ATTEMPTS: "Too many attempts. Wait 15 minutes, then try again.",
    LINK_EXPIRED: "This link has expired or was already used. Ask the owner for a new one.",
    EMAIL_TAKEN: "Someone on the team already uses this email.",
    ROLE_REQUIRED: "Choose at least one role.",
    LAST_OWNER: "The agency needs at least one owner. Make someone else an owner first.",
    CANNOT_DEACTIVATE_SELF: "You can't deactivate your own account.",
    NOT_ACTIVE: "This account is deactivated. Reactivate it first.",
    CLIENT_EXISTS: "You already have a client with this name.",
    PACKAGE_REQUIRED: "Add at least one post to the package.",
    CYCLE_ENDED: "This month has already ended. Choose dates that include today or later.",
    SLOTS_MISMATCH: "The post slots didn't match the package. Try again.",
    STALE: "Someone else changed this first. Check the latest version, then try again.",
    NO_CYCLE_FOR_DATE: "This client has no month that covers that date.",
    CANNOT_ASSIGN: "That person can't be given posts. Choose someone active.",
    STEP_NOT_ALLOWED: "Your role can't make that change.",
    COMMENT_REQUIRED: "Say what needs to change.",
    NEEDS_RECHECK: "This post will go back to internal review.",
    NO_CYCLE: "This client has no active month, so there is nothing to price yet.",
    BAD_DUE_DATE: "Choose a due date within a year of the month's start.",
    PRICE_BELOW_DISCOUNT: "The price can't be less than the discount already given.",
    CYCLE_OVERLAP: "Those dates overlap the month before. Start on or after its renewal date.",
    NOT_RENEWED: "This month isn't renewed yet, so there is nothing to pay for.",
    FUTURE_PAYMENT: "The payment date can't be in the future.",
    NEXT_MONTH_PAID: "A payment is already recorded for the next month. Void it first.",
    NEXT_MONTH_HAS_WORK: "Work has already started for the next month.",
    NOT_READY: "Only posts in internal review can be sent to the client. Move them there first.",
    ONE_CLIENT: "Choose posts from one client at a time. Each client gets their own link.",
    APPROVAL_ENDED: "This link no longer works. Ask the agency for a new one.",
    ALREADY_ANSWERED: "This post was already answered.",
    OUTDATED: "This post has just changed. A newer version is coming.",
    SLOW_DOWN: "Too many tries. Wait a minute, then try again.",
    MONTH_NOT_PAST: "Only months before the client's current one can be added from a sheet.",
    TWO_OPEN_MONTHS: "A client can have only one month running. Leave one of them out.",
    IMPORT_REPEAT: "Some of these are already in the app, so nothing was added. Choose the file again to see which.",
    BAD_IMAGE: "That file isn't a photo we can read. Use a JPG, PNG or WebP up to 5 MB.",
    CHECK_FIELDS: "Check the highlighted fields.",
    UNKNOWN: "Something went wrong on our side. Try again.",
    OFFLINE: "Couldn't reach the server. Check your internet and try again.",
  },
} as const;

export type ErrorCode = keyof typeof text.errors;
export const isErrorCode = (code: string): code is ErrorCode => Object.hasOwn(text.errors, code);
