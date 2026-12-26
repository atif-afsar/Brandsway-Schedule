"use client";

import { ArrowUpRight, ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { announceChange } from "@/components/app/live";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/api";
import { POST_TYPES, type PostType } from "@/lib/cycles";
import { addDays, dayName, daysBetween, longDayName, shortDay, weekday } from "@/lib/dates";
import { flagOf, type Person, type PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Flag } from "./parts";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

type Props = {
  posts: PostRow[];
  from: string;
  /** The first day after the sheet. */
  to: string;
  clientId: string;
  /** False for a paused client, who cannot get new posts. */
  canAdd: boolean;
  now: string;
  people: Person[];
  actions: PostActions;
  onOpen: (post: PostRow) => void;
};
const cellInput = "rounded-lg bg-transparent hover:bg-ground focus:bg-surface";

/** One client's days in the same order and columns as their tab in the Excel file. Everything can be changed in place. */
export function SheetView({ posts, from, to, clientId, canAdd, now, people, actions, onOpen }: Props) {
  const names = useId();
  const days = Array.from({ length: Math.max(0, daysBetween(from, to)) }, (_, index) => addDays(from, index)).map((date) => ({
    date,
    posts: posts.filter((post) => post.date === date),
    sunday: weekday(date) === 0,
  }));
  const known = [...new Set([...people.map((person) => person.name), ...posts.flatMap((post) => post.assigneeName ?? [])])].sort();
  const row = (post: PostRow) => ({ post, actions });
  const add = (date: string) => canAdd && <AddPost date={date} clientId={clientId} />;

  if (!days.length)
    return (
      <div className="card px-6 py-14 text-center">
        <h2 className="text-xl font-bold">Nothing planned in this month</h2>
        <p className="mt-1 text-ink-soft">This client has no days here. Use the arrows to open another month.</p>
      </div>
    );
  return (
    <>
      <datalist id={names}>
        {known.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="card overflow-clip max-xl:hidden">
        <table className="w-full table-fixed">
          <thead>
            <tr className="text-left text-sm text-ink-soft [&_th]:sticky [&_th]:top-0 [&_th]:z-1 [&_th]:h-11 [&_th]:bg-sunken [&_th]:px-2 [&_th]:font-semibold [&_th]:shadow-[inset_0_-1px_var(--color-line)]">
              <th className="w-28 pl-5!">Day</th>
              <th className="w-20">Date</th>
              <th className="w-30">Post type</th>
              <th>Content</th>
              <th className="w-28">Post link</th>
              <th className="w-32">Created by</th>
              <th className="w-42">Posted</th>
              <th className="w-12">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map(({ date, posts: own, sunday }) => {
              const day = (
                <>
                  <td rowSpan={own.length || 1} className="py-2 pr-2 pl-5 align-top leading-7">
                    {longDayName(date)}
                    {date === now && <span className="block text-sm leading-tight font-semibold text-brand-deep">Today</span>}
                  </td>
                  <td rowSpan={own.length || 1} className="px-2 py-2 align-top leading-7 font-medium whitespace-nowrap">
                    {shortDay(date)}
                  </td>
                </>
              );
              if (!own.length)
                return (
                  <tr key={date} className={cn("h-11 border-t border-line", sunday ? "border-wine bg-wine text-white" : "text-ink-soft")}>
                    {day}
                    <td colSpan={6}>{sunday ? <span className="px-2">Holiday</span> : add(date)}</td>
                  </tr>
                );
              return own.map((post, index) => (
                <tr key={post.id} className={cn("border-t border-line align-top transition-colors hover:bg-sunken", date === now && "bg-brand-wash/50", post.status === "cancelled" && "text-ink-faint")}>
                  {index === 0 && day}
                  <td>
                    <TypeSelect {...row(post)} />
                  </td>
                  <td>
                    <Topic {...row(post)} />
                  </td>
                  <td className="px-2">
                    <PostLink post={post} onOpen={onOpen} />
                  </td>
                  <td>
                    <Maker {...row(post)} people={people} list={names} />
                  </td>
                  <td>
                    <Posted {...row(post)} now={now} />
                  </td>
                  <td>
                    <OpenButton post={post} onOpen={onOpen} />
                  </td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>

      <ul className="overflow-hidden card xl:hidden">
        {days.map(({ date, posts: own, sunday }) => (
          <li key={date} className={cn("flex gap-1 border-t border-line first:border-t-0", !own.length && sunday && "border-wine bg-wine text-white")}>
            <p className={cn("w-15 shrink-0 py-2.5 pl-3 text-[15px] leading-tight", !own.length && !sunday && "text-ink-soft")}>
              <span className="block font-bold">{shortDay(date)}</span>
              {dayName(date).slice(0, 3)}
              {date === now && <span className="block text-sm font-semibold text-brand-deep">Today</span>}
            </p>
            <div className="min-w-0 flex-1 divide-y divide-line">
              {!own.length && (sunday ? <p className="flex min-h-12 items-center px-2">Holiday</p> : add(date))}
              {own.map((post) => (
                <div key={post.id} className={cn("py-1", post.status === "cancelled" && "text-ink-faint")}>
                  <div className="flex items-center">
                    <TypeSelect {...row(post)} className="w-auto text-ink-soft" />
                    <span className="ml-auto" />
                    <OpenButton post={post} onOpen={onOpen} />
                  </div>
                  <Topic {...row(post)} />
                  <div className="flex items-center gap-2 px-2">
                    <PostLink post={post} onOpen={onOpen} />
                    <Maker {...row(post)} people={people} list={names} className="min-w-0 flex-1" />
                  </div>
                  <Posted {...row(post)} now={now} word />
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

type Cell = { post: PostRow; actions: PostActions };

function TypeSelect({ post, actions, className }: Cell & { className?: string }) {
  return (
    <select
      value={post.type}
      aria-label={`Post type for ${titleOf(post)}`}
      onChange={(event) => {
        const type = event.target.value as PostType;
        actions.change(post, { type }, { type });
      }}
      className={cn(cellInput, "h-11 w-full cursor-pointer px-2", className)}
    >
      {POST_TYPES.map((type) => (
        <option key={type} value={type}>
          {text.postTypes[type].one}
        </option>
      ))}
    </select>
  );
}

/** Grows with its words, so a long topic is never cut off. */
function Topic({ post, actions }: Cell) {
  return (
    <textarea
      key={post.topic}
      defaultValue={post.topic ?? ""}
      rows={1}
      maxLength={200}
      placeholder="Add content"
      aria-label={`Content for ${dayName(post.date)}, ${text.postTypes[post.type].one}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.value = post.topic ?? "";
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const topic = event.target.value.replace(/\s+/g, " ").trim() || null;
        if (topic !== post.topic) actions.change(post, { topic }, { topic });
      }}
      className={cn(cellInput, "block field-sizing-content min-h-11 w-full resize-none px-2 py-2.5 leading-6 font-medium placeholder:font-normal placeholder:text-ink-faint")}
    />
  );
}

function PostLink({ post, onOpen }: { post: PostRow; onOpen: Props["onOpen"] }) {
  const address = post.assetUrl ?? post.liveUrl;
  if (!address)
    return (
      <button onClick={() => onOpen(post)} aria-label={`Add link: ${titleOf(post)}`} className="min-h-11 rounded-lg text-[15px] whitespace-nowrap text-ink-faint hover:text-ink">
        Add link
      </button>
    );
  return (
    <a href={address} target="_blank" rel="noopener noreferrer" aria-label={`Open link: ${titleOf(post)}`} className="inline-flex min-h-11 items-center gap-1.5 font-medium whitespace-nowrap underline underline-offset-4">
      Open <ExternalLink className="size-4 text-ink-faint" aria-hidden />
    </a>
  );
}

/** Any name can be typed. A team member's name also gives them the post. */
function Maker({ post, actions, people, list, className }: Cell & { people: Person[]; list: string; className?: string }) {
  return (
    <input
      key={post.assigneeName}
      defaultValue={post.assigneeName ?? ""}
      list={list}
      maxLength={120}
      placeholder="Add name"
      autoComplete="off"
      aria-label={`Created by, for ${titleOf(post)}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.value = post.assigneeName ?? "";
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const name = event.target.value.trim() || null;
        if (name === post.assigneeName) return;
        const person = people.find((item) => item.name.toLowerCase() === name?.toLowerCase());
        actions.change(post, person ? { assigneeId: person.id } : { assigneeId: null, madeBy: name }, { assigneeId: person?.id ?? null, assigneeName: person?.name ?? name });
      }}
      className={cn(cellInput, "h-11 w-full truncate px-2 placeholder:text-ink-faint", className)}
    />
  );
}

/** The tick from the Excel file. Steps in between, such as Sent to client, show beside it. */
function Posted({ post, actions, now, word }: Cell & { now: string; word?: boolean }) {
  const posted = post.status === "posted";
  return (
    <div className="flex min-h-11 items-center gap-1">
      <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 px-2">
        <input type="checkbox" checked={posted} onChange={(event) => actions.tick(post, event.target.checked)} aria-label={`Posted: ${titleOf(post)}`} className="size-5.5 shrink-0 [--tick:var(--color-green)]" />
        {(word || posted) && <span aria-hidden className={posted ? "font-medium text-green" : "text-ink-soft"}>Posted</span>}
      </label>
      {post.status === "idea" || posted ? flagOf(post, now) === "late" && <Flag post={post} now={now} /> : post.status === "cancelled" ? !word && <span>Not posted</span> : <StatusBadge status={post.status} />}
    </div>
  );
}

function OpenButton({ post, onOpen }: { post: PostRow; onOpen: Props["onOpen"] }) {
  return (
    <Button look="quiet" size="icon" onClick={() => onOpen(post)} aria-label={`Open ${titleOf(post)}`}>
      <ArrowUpRight aria-hidden />
    </Button>
  );
}

/** Choosing a type on an empty day makes the post. */
function AddPost({ date, clientId }: { date: string; clientId: string }) {
  const [busy, setBusy] = useState(false);
  async function make(type: string) {
    setBusy(true);
    try {
      await api("POST", "/api/posts", { clientId, type, date, topic: null, assigneeId: null });
      announceChange();
    } catch (error) {
      toast.error(messageOf(error));
    }
    setBusy(false);
  }
  return (
    <select value="" disabled={busy} aria-label={`Add a post on ${dayName(date)}`} onChange={(event) => void make(event.target.value)} className={cn(cellInput, "h-11 w-28 cursor-pointer px-2 text-ink-faint")}>
      <option value="">{busy ? "Adding" : "Add"}</option>
      {POST_TYPES.map((type) => (
        <option key={type} value={type}>
          {text.postTypes[type].one}
        </option>
      ))}
    </select>
  );
}
