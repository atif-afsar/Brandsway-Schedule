export const POST_STATUSES = [
  "idea",
  "in_progress",
  "internal_review",
  "sent_to_client",
  "changes_needed",
  "approved",
  "posted",
  "cancelled",
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
