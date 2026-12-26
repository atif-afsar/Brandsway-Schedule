"use client";

import { Avatar } from "@/components/app/person";
import { dayName } from "@/lib/dates";
import type { PostRow } from "@/lib/posts";
import { cn } from "@/lib/utils";
import { Flag, StatusMenu, StepButton, TypeMark } from "./parts";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

type Props = {
  post: PostRow;
  now: string;
  manages: boolean;
  actions: PostActions;
  onOpen: (post: PostRow) => void;
  showClient?: boolean;
  showPerson?: boolean;
  className?: string;
};

/** A post as a card: used on phones, in My tasks and for a chosen calendar day. */
export function PostCard({ post, now, manages, actions, onOpen, showClient = true, showPerson = true, className }: Props) {
  return (
    <article className={cn("card flex flex-col p-4 transition duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lift", className)}>
      <div className="flex items-start gap-3">
        <button onClick={() => onOpen(post)} className="-m-1 min-h-11 min-w-0 flex-1 rounded-lg p-1 text-left">
          <span className="flex items-center gap-2 text-[15px] text-ink-soft">
            <TypeMark type={post.type} />
            <span className="truncate">{showClient ? `${post.clientName}, ${dayName(post.date)}` : dayName(post.date)}</span>
          </span>
          <span className={cn("mt-0.5 line-clamp-2 text-[17px] leading-snug font-semibold", !post.topic && "font-medium text-ink-faint")}>
            {titleOf(post)}
          </span>
        </button>
        {showPerson && post.assigneeName && (
          <span title={post.assigneeName}>
            <Avatar name={post.assigneeName} className="size-8 text-[13px]" />
            <span className="sr-only">Assigned to {post.assigneeName}</span>
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2">
        <span className="flex flex-wrap items-center gap-x-3">
          <StatusMenu post={post} manages={manages} actions={actions} />
          <Flag post={post} now={now} />
        </span>
        <StepButton post={post} manages={manages} actions={actions} className="ml-auto max-sm:flex-1" />
      </div>
    </article>
  );
}
