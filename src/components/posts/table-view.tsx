"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { dayName } from "@/lib/dates";
import type { Person, PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { DateButton, Flag, StatusMenu, StepButton, TypeMark } from "./parts";
import { PostCard } from "./post-card";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

type Props = {
  posts: PostRow[];
  people: Person[];
  now: string;
  actions: PostActions;
  onOpen: (post: PostRow) => void;
  showClient: boolean;
  chosen: Set<string>;
  onChoose: (ids: Set<string>) => void;
  /** On phones, boxes appear only after tapping Select. */
  selecting: boolean;
};

const PAGE = 60;
const box = "size-5 cursor-pointer";

/** Saves when you leave the box or press Enter. Escape puts the old text back. */
function TopicInput({ post, actions }: { post: PostRow; actions: PostActions }) {
  return (
    <input
      key={post.topic}
      defaultValue={post.topic ?? ""}
      placeholder="Add topic"
      maxLength={200}
      aria-label={`Topic for ${post.clientName}, ${dayName(post.date)}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.value = post.topic ?? "";
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const topic = event.target.value.trim() || null;
        if (topic !== post.topic) actions.change(post, { topic }, { topic });
      }}
      className="h-11 w-full truncate rounded-lg bg-transparent px-2 font-medium placeholder:font-normal placeholder:text-ink-faint hover:bg-ground focus:bg-surface"
    />
  );
}

export function TableView({ posts, people, now, actions, onOpen, showClient, chosen, onChoose, selecting }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const shown = posts.slice(0, limit);
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onChoose(next);
  };
  const all = posts.length > 0 && posts.every((post) => chosen.has(post.id));

  return (
    <>
      <ul className="stagger space-y-3 xl:hidden">
        {shown.map((post) => (
          <li key={post.id} className="flex items-start gap-1">
            {selecting && (
              <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                <input type="checkbox" className={box} checked={chosen.has(post.id)} onChange={() => toggle(post.id)} />
                <span className="sr-only">Select {titleOf(post)}</span>
              </label>
            )}
            <PostCard post={post} now={now} manages actions={actions} onOpen={onOpen} showClient={showClient} className="min-w-0 flex-1" />
          </li>
        ))}
      </ul>

      <div className="hidden card xl:block">
        <table className="w-full table-fixed">
          <thead>
            <tr className="text-left text-sm text-ink-faint [&_th]:font-medium">
              <th className="w-12 py-1 pl-3">
                <label className="grid size-11 cursor-pointer place-items-center">
                  <input type="checkbox" className={box} checked={all} onChange={() => onChoose(new Set(all ? [] : posts.map((p) => p.id)))} />
                  <span className="sr-only">Select all {posts.length} posts</span>
                </label>
              </th>
              <th className="w-25 px-2">Date</th>
              {showClient && <th className="w-44 px-2 max-2xl:hidden">Client</th>}
              <th className="w-12 px-2 2xl:w-32">
                <span className="sr-only 2xl:not-sr-only">Type</span>
              </th>
              <th className="px-2">{showClient && <span className="2xl:hidden">Client and topic</span>}<span className={showClient ? "max-2xl:hidden" : undefined}>Topic</span></th>
              <th className="w-36 px-2">Assigned to</th>
              <th className="w-42 px-2">Status</th>
              <th className="w-42 px-2">Next step</th>
              <th className="w-14">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((post) => (
              <tr key={post.id} className={cn("border-t border-line transition-colors hover:bg-sunken", chosen.has(post.id) && "bg-sunken", post.status === "cancelled" && "text-ink-faint")}>
                <td className="py-1.5 pl-3">
                  <label className="grid size-11 cursor-pointer place-items-center">
                    <input type="checkbox" className={box} checked={chosen.has(post.id)} onChange={() => toggle(post.id)} />
                    <span className="sr-only">Select {titleOf(post)}</span>
                  </label>
                </td>
                <td>
                  <DateButton value={post.date} label="Publish date" onPick={(date) => actions.change(post, { date }, { date })} />
                </td>
                {showClient && <td className="truncate px-2 font-medium max-2xl:hidden">{post.clientName}</td>}
                <td className="px-2">
                  <span className="flex items-center gap-2 text-[15px]">
                    <TypeMark type={post.type} />
                    <span aria-hidden className="max-2xl:hidden">{text.postTypes[post.type].one}</span>
                  </span>
                </td>
                <td className={cn(showClient && "max-2xl:pt-2")}>
                  {/* Laptops have no room for a client column, so the name sits above the topic. */}
                  {showClient && <span className="-mb-1.5 block truncate px-2 text-[15px] text-ink-soft 2xl:hidden">{post.clientName}</span>}
                  <TopicInput post={post} actions={actions} />
                </td>
                <td>
                  <select
                    value={post.assigneeId ?? ""}
                    aria-label={`Assigned to, for ${titleOf(post)}`}
                    onChange={(event) => {
                      const assigneeId = event.target.value || null;
                      const assigneeName = people.find((person) => person.id === assigneeId)?.name ?? null;
                      actions.change(post, { assigneeId }, { assigneeId, assigneeName });
                    }}
                    className={cn("h-11 w-full cursor-pointer truncate rounded-lg bg-transparent px-2 hover:bg-ground", !post.assigneeId && "text-ink-faint")}
                  >
                    <option value="">{(!post.assigneeId && post.assigneeName) || "Unassigned"}</option>
                    {post.assigneeId && !people.some((person) => person.id === post.assigneeId) && (
                      <option value={post.assigneeId}>{post.assigneeName}</option>
                    )}
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2">
                  <StatusMenu post={post} manages actions={actions} />
                  <span className="-mt-1 block pb-1 pl-1.5 empty:hidden">
                    <Flag post={post} now={now} />
                  </span>
                </td>
                <td className="px-2">
                  <StepButton post={post} manages actions={actions} />
                </td>
                <td>
                  <Button look="quiet" size="icon" onClick={() => onOpen(post)} aria-label={`Open ${titleOf(post)}`}>
                    <ArrowUpRight aria-hidden />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {posts.length > limit && (
        <div className="mt-4 text-center">
          <Button look="plain" onClick={() => setLimit(limit + PAGE * 2)}>
            Show more ({posts.length - limit} left)
          </Button>
        </div>
      )}
    </>
  );
}
