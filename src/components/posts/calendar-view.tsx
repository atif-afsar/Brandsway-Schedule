"use client";

import { useState } from "react";
import { TYPE_ICON } from "@/components/clients/post-type";
import { STATUS_TINT } from "@/components/app/status-badge";
import { addDays, dayName, daysBetween, shortDay, weekday } from "@/lib/dates";
import { flagOf, type PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { DragArea, Draggable, DropZone } from "./drag";
import { PostCard } from "./post-card";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FIT = 4;

function Chip({ post, now, showClient, onOpen }: { post: PostRow; now: string; showClient: boolean; onOpen?: (post: PostRow) => void }) {
  const Icon = TYPE_ICON[post.type];
  const late = flagOf(post, now) === "late";
  return (
    // Compact for a mouse, full size for fingers.
    <button
      data-compact
      onClick={() => onOpen?.(post)}
      title={`${post.clientName}: ${titleOf(post)}. ${text.status[post.status]}`}
      className={cn("flex h-8 w-full items-center pointer-coarse:h-11 gap-1.5 rounded-lg px-2 text-left text-sm font-semibold transition duration-150 hover:brightness-95 active:scale-[0.97]", STATUS_TINT[post.status], late && "outline-2 -outline-offset-2 outline-brand")}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{showClient ? post.clientName : (post.topic ?? text.postTypes[post.type].one)}</span>
      <span className="sr-only">
        , {text.postTypes[post.type].one}, {text.status[post.status]}
        {late && ", late"}
      </span>
    </button>
  );
}

type Props = {
  posts: PostRow[];
  from: string;
  /** The first day after the range. */
  to: string;
  now: string;
  actions: PostActions;
  onOpen: (post: PostRow) => void;
  showClient: boolean;
};

export function CalendarView({ posts, from, to, now, actions, onOpen, showClient }: Props) {
  const [picked, setPicked] = useState(now >= from && now < to ? now : from);
  const [opened, setOpened] = useState<string>();
  const day = picked >= from && picked < to ? picked : from;
  const byDay = new Map<string, PostRow[]>();
  for (const post of posts) byDay.set(post.date, [...(byDay.get(post.date) ?? []), post]);

  const lead = (weekday(from) + 6) % 7;
  const total = Math.ceil((lead + daysBetween(from, to)) / 7) * 7;
  const days = Array.from({ length: total }, (_, index) => addDays(from, index - lead));
  const label = (date: string) => (date === from || date.endsWith("-01") ? shortDay(date) : Number(date.slice(8)));
  const dayPosts = byDay.get(day) ?? [];

  return (
    <>
      {/* Phones: a small month to choose a day from, with that day's posts below. */}
      <div className="lg:hidden">
        <div className="grid grid-cols-7 gap-1 card p-2.5">
          {WEEK.map((name) => (
            <span key={name} aria-hidden className="pb-1 text-center text-[13px] text-ink-faint">
              {name}
            </span>
          ))}
          {days.map((date) => {
            if (date < from || date >= to) return <span key={date} />;
            const items = byDay.get(date) ?? [];
            return (
              <button
                key={date}
                onClick={() => setPicked(date)}
                aria-pressed={date === day}
                aria-label={`${dayName(date)}, ${items.length} ${items.length === 1 ? "post" : "posts"}`}
                className={cn(
                  "flex h-13 flex-col items-center gap-1 rounded-xl pt-1.5 font-semibold transition-colors aria-pressed:bg-wine aria-pressed:text-white",
                  date === now && "outline-2 -outline-offset-2 outline-brand",
                  weekday(date) === 0 && "text-ink-faint",
                )}
              >
                <span className="leading-none">{Number(date.slice(8))}</span>
                <span className="flex gap-0.5">
                  {items.slice(0, 4).map((post) => (
                    <span
                      key={post.id}
                      className={cn(
                        "size-1.5 rounded-full",
                        flagOf(post, now) === "late" ? "bg-brand" : post.status === "posted" ? "bg-green" : "bg-current opacity-60",
                      )}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <h2 className="mt-5 mb-3 text-lg font-bold">{dayName(day)}</h2>
        {dayPosts.length ? (
          <div className="space-y-3">
            {dayPosts.map((post) => (
              <PostCard key={post.id} post={post} now={now} manages actions={actions} onOpen={onOpen} showClient={showClient} />
            ))}
          </div>
        ) : (
          <p className="text-ink-soft">Nothing planned for this day.</p>
        )}
      </div>

      <div className="hidden overflow-hidden card lg:block">
        <div aria-hidden className="grid grid-cols-7 border-b text-sm font-medium text-ink-faint">
          {WEEK.map((name) => (
            <span key={name} className="px-3 py-2">
              {name}
            </span>
          ))}
        </div>
        <DragArea
          id="calendar"
          posts={posts}
          onDrop={(post, date) => date !== post.date && actions.change(post, { date }, { date })}
          preview={(post) => <Chip post={post} now={now} showClient={showClient} />}
        >
          <div className="grid grid-cols-7 gap-px bg-line">
            {days.map((date) => {
              if (date < from || date >= to) return <div key={date} className="bg-ground" />;
              const items = byDay.get(date) ?? [];
              const fit = opened === date || items.length <= FIT ? items : items.slice(0, FIT - 1);
              return (
                <DropZone key={date} id={date} over="bg-blue-wash" className={cn("min-h-28 min-w-0 p-1.5", weekday(date) === 0 ? "bg-sunken" : "bg-surface")}>
                  <h2
                    aria-label={dayName(date)}
                    className={cn(
                      "mb-1 inline-block rounded-full px-1.5 text-sm font-semibold",
                      date === now ? "bg-brand text-white" : date < now || weekday(date) === 0 ? "text-ink-faint" : "text-ink-soft",
                    )}
                  >
                    {label(date)}
                  </h2>
                  <div className="space-y-1">
                    {fit.map((post) => (
                      <Draggable key={post.id} id={post.id}>
                        <Chip post={post} now={now} showClient={showClient} onOpen={onOpen} />
                      </Draggable>
                    ))}
                    {fit.length < items.length && (
                      <button data-compact onClick={() => setOpened(date)} className="h-8 w-full pointer-coarse:h-11 rounded-lg px-2 text-left text-sm font-semibold text-ink-soft hover:bg-ground">
                        {items.length - fit.length} more
                      </button>
                    )}
                  </div>
                </DropZone>
              );
            })}
          </div>
        </DragArea>
      </div>
    </>
  );
}
