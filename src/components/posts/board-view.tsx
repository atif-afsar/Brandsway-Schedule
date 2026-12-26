"use client";

import { useState } from "react";
import { Avatar } from "@/components/app/person";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { dayName } from "@/lib/dates";
import { canMove, type PostRow } from "@/lib/posts";
import { POST_STATUSES, type PostStatus } from "@/lib/status";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { DragArea, Draggable, DropZone } from "./drag";
import { Flag, StepButton, TypeMark } from "./parts";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

type Props = { posts: PostRow[]; now: string; actions: PostActions; onOpen: (post: PostRow) => void; showClient: boolean };
const FIT = 25;

function BoardCard({ post, now, actions, onOpen, showClient }: Omit<Props, "posts"> & { post: PostRow }) {
  return (
    <article className="card p-3 transition duration-200 ease-out hover:shadow-lift">
      <button onClick={() => onOpen(post)} className="block min-h-11 w-full rounded-lg text-left">
        <span className="flex items-center gap-1.5 text-sm text-ink-soft">
          <TypeMark type={post.type} className="size-4" />
          <span className="truncate">{showClient ? post.clientName : text.postTypes[post.type].one}</span>
        </span>
        <span className={cn("mt-0.5 line-clamp-2 leading-snug font-semibold", !post.topic && "font-medium text-ink-faint")}>{titleOf(post)}</span>
      </button>
      <div className="mt-1.5 flex min-h-8 items-center justify-between gap-2 text-sm">
        <span className="flex flex-wrap items-center gap-x-2.5 text-ink-soft">
          {dayName(post.date)}
          <Flag post={post} now={now} />
        </span>
        {post.assigneeName && (
          <span title={post.assigneeName}>
            <Avatar name={post.assigneeName} className="size-7 text-xs" />
            <span className="sr-only">Assigned to {post.assigneeName}</span>
          </span>
        )}
      </div>
      <StepButton post={post} manages actions={actions} className="mt-2 w-full" />
    </article>
  );
}

export function BoardView({ posts, now, actions, onOpen, showClient }: Props) {
  const [full, setFull] = useState(new Set<PostStatus>());
  return (
    <DragArea
      id="board"
      posts={posts}
      onDrop={(post, status) => canMove(post.status, status as PostStatus, true) && actions.move(post, status as PostStatus)}
      preview={(post) => <BoardCard post={post} now={now} actions={actions} onOpen={onOpen} showClient={showClient} />}
    >
      {/* Focusable so the columns can be scrolled with the arrow keys. */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Board"
        className="relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:snap-none lg:px-8"
      >
        {POST_STATUSES.map((status) => {
          const items = posts.filter((post) => post.status === status);
          const shown = full.has(status) ? items : items.slice(0, FIT);
          return (
            <DropZone
              key={status}
              id={status}
              over="outline-2 -outline-offset-2 outline-ink"
              className="flex w-70 shrink-0 snap-start flex-col rounded-3xl bg-ink/5 p-2.5 lg:max-h-[calc(100dvh-13rem)]"
            >
              <h2 className="mb-2 flex items-center justify-between pr-2">
                <StatusBadge status={status} />
                <span className="text-sm font-semibold text-ink-soft tabular-nums">{items.length}</span>
              </h2>
              <div className="min-h-24 flex-1 space-y-2 lg:overflow-y-auto">
                {shown.map((post) => (
                  <Draggable key={post.id} id={post.id}>
                    <BoardCard post={post} now={now} actions={actions} onOpen={onOpen} showClient={showClient} />
                  </Draggable>
                ))}
                {shown.length < items.length && (
                  <Button look="quiet" className="w-full" onClick={() => setFull(new Set(full).add(status))}>
                    Show {items.length - shown.length} more
                  </Button>
                )}
              </div>
            </DropZone>
          );
        })}
      </div>
    </DragArea>
  );
}
