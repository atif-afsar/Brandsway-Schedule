"use client";

import { CircleCheck } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { PostCard } from "@/components/posts/post-card";
import { PostSheet, useOpenPost } from "@/components/posts/post-sheet";
import { usePosts } from "@/components/posts/use-posts";
import { sectionOf, TASK_SECTIONS, type Person, type PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

export function TaskList({ tasks, manages, people, now }: { tasks: PostRow[]; manages: boolean; people: Person[]; now: string }) {
  const { posts, actions, dialog } = usePosts(tasks);
  const opened = useOpenPost();
  const sections = TASK_SECTIONS.map((key) => ({ key, items: posts.filter((post) => sectionOf(post, now) === key) })).filter(
    (section) => section.items.length,
  );
  const toDo = sections.filter((section) => section.key !== "review").reduce((sum, section) => sum + section.items.length, 0);
  return (
    <>
      <PageHeader title={text.pages.tasks} note={sections.length ? `${toDo} ${toDo === 1 ? "post" : "posts"} to work on` : undefined} />
      {!sections.length && (
        <div className="rounded-3xl border bg-surface px-6 py-16 text-center">
          <CircleCheck className="mx-auto size-9 text-green" aria-hidden />
          <h2 className="mt-3 text-xl font-bold">You&apos;re all caught up</h2>
          <p className="mt-1 text-ink-soft">New posts appear here as soon as they are assigned to you.</p>
        </div>
      )}
      <div className="space-y-8">
        {sections.map(({ key, items }) => (
          <section key={key} aria-labelledby={`tasks-${key}`}>
            <h2
              id={`tasks-${key}`}
              className={cn("mb-3 flex items-baseline gap-2 text-xl font-bold", (key === "changes" || key === "late") && "text-brand-deep")}
            >
              {text.tasks[key]}
              <span className="text-base font-semibold text-ink-faint">{items.length}</span>
            </h2>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {items.map((post) => (
                <li key={post.id} className="min-w-0">
                  <PostCard post={post} now={now} manages={manages} actions={actions} onOpen={opened.open} showPerson={false} className="h-full" />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <PostSheet id={opened.id} row={posts.find((post) => post.id === opened.id)} onClose={opened.close} manages={manages} people={people} now={now} />
      {dialog}
    </>
  );
}
