import type { ReactNode } from "react";
import type { PostStatus } from "@/lib/status";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const ring = <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />;
const mark = (d: string, stroke = "currentColor") => (
  <path d={d} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
);

/** The mark fills up as a post moves forward, so progress reads without relying on colour. */
const LOOK: Record<PostStatus, { style: string; icon: ReactNode }> = {
  idea: {
    style: "bg-ground text-ink-faint",
    icon: <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.6 2.3" />,
  },
  in_progress: { style: "bg-blue-wash text-blue", icon: <>{ring}<path d="M8 4.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" /></> },
  internal_review: {
    style: "bg-violet-wash text-violet",
    icon: <>{ring}<path d="M8 8V4.5A3.5 3.5 0 1 1 4.5 8z" fill="currentColor" /></>,
  },
  sent_to_client: { style: "bg-amber-wash text-amber", icon: <>{ring}{mark("M5.4 8h5M8.4 5.9 10.6 8l-2.2 2.1")}</> },
  changes_needed: { style: "bg-brand-wash text-brand-deep", icon: <>{ring}{mark("M8 4.9v3.4M8 11v.05")}</> },
  approved: { style: "bg-green-wash text-green", icon: <>{ring}{mark("m5.5 8.2 1.8 1.8 3.3-3.7")}</> },
  posted: { style: "bg-green text-white", icon: <><circle cx="8" cy="8" r="7" fill="currentColor" />{mark("m5.2 8.2 2 2 3.7-4.1", "var(--color-green)")}</> },
  cancelled: { style: "bg-ground text-ink-faint line-through", icon: <>{ring}{mark("m6 6 4 4M10 6l-4 4")}</> },
};

export function StatusBadge({ status, className }: { status: PostStatus; className?: string }) {
  const { style, icon } = LOOK[status];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full pr-3 pl-1.5 text-sm font-semibold whitespace-nowrap", style, className)}>
      <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden>
        {icon}
      </svg>
      {text.status[status]}
    </span>
  );
}
