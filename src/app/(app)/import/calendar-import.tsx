"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { announceChange } from "@/components/app/live";
import { StatusBadge } from "@/components/app/status-badge";
import { TYPE_ICON } from "@/components/clients/post-type";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/api";
import { calendarRequest, readCalendar, statusOf, type Calendar, type CalendarResult, type OldUnticked } from "@/lib/calendar";
import { addDays, dayName, shortDay } from "@/lib/dates";
import type { Person } from "@/lib/posts";
import { plain, type Grid } from "@/lib/sheet";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import type { ImportClient } from "@/server/import";
import { Choices, ConfirmBar, Finished } from "./parts";

const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/** Every client in the file at once. All tabs are ticked, so one button brings everything in. */
export function CalendarImport({ grids, fileName, clients, people, now }: { grids: Grid[]; fileName: string; clients: ImportClient[]; people: Person[]; now: string }) {
  const [{ calendars, unread }] = useState(() => {
    const read = grids.map((grid) => ({ grid, calendar: readCalendar(grid, fileName, now) }));
    return { calendars: read.flatMap(({ calendar }) => calendar ?? []), unread: read.filter(({ calendar }) => !calendar).map(({ grid }) => grid.name) };
  });
  const [left, setLeft] = useState(new Set<number>());
  const [open, setOpen] = useState<number>();
  const [old, setOld] = useState<OldUnticked>("cancelled");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [result, setResult] = useState<CalendarResult & { clients: number }>();

  const idOf = (calendar: Calendar) => clients.find((client) => plain(client.name) === plain(calendar.name))?.id ?? null;
  const chosen = calendars.flatMap((calendar, index) => (left.has(index) ? [] : [{ calendar, id: idOf(calendar) }]));
  const posts = chosen.reduce((sum, { calendar }) => sum + calendar.posts.length, 0);
  const unticked = chosen.reduce(
    (sum, { calendar }) => sum + calendar.posts.filter((post) => !post.posted && statusOf(post, calendar, now, "cancelled") === "cancelled").length,
    0,
  );

  async function save() {
    setBusy(true);
    setProblem(undefined);
    try {
      const done = await api<CalendarResult>("POST", "/api/import/calendar", calendarRequest(chosen, people, old, now));
      setResult({ ...done, clients: chosen.length });
      announceChange();
      window.scrollTo({ top: 0 });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  if (result)
    return (
      <Finished
        title={result.added + result.updated + result.removed ? `${many(result.clients, "client")} ready` : "Everything already matches your Excel"}
        note={[
          result.added && `${many(result.added, "post")} added`,
          result.updated && `${many(result.updated, "post")} updated`,
          result.removed && `${many(result.removed, "post")} removed, because ${result.removed === 1 ? "it is" : "they are"} not in your Excel`,
          result.skipped && `${many(result.skipped, "post")} left out, because the client has no month for that date`,
        ]
          .filter(Boolean)
          .join(". ")}
      >
        <Button asChild>
          <Link href="/content">See the calendar</Link>
        </Button>
        <Button asChild look="plain">
          <Link href="/clients">See all clients</Link>
        </Button>
      </Finished>
    );

  return (
    <>
      <h2 className="text-xl font-bold">
        {many(calendars.length, "client")} found in this file
      </h2>
      <p className="mb-4 text-ink-soft">Check the names, then press the button. Untick a client to leave them out.</p>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border bg-surface">
        {calendars.map((calendar, index) => {
          const current = calendar.months.find((month) => month.status === "active");
          const inMonth = calendar.posts.filter((post) => current && post.date >= current.start && post.date < current.end);
          const here = idOf(calendar);
          return (
            <li key={index} className={cn(left.has(index) && "bg-ground")}>
              <div className="flex items-center gap-1 pr-2 pl-3 sm:pl-4">
                <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                  <input
                    type="checkbox"
                    checked={!left.has(index)}
                    aria-label={`Include ${calendar.name}`}
                    onChange={() => setLeft((all) => (all.has(index) ? new Set([...all].filter((item) => item !== index)) : new Set([...all, index])))}
                    className="size-5 accent-ink"
                  />
                </label>
                <button aria-expanded={open === index} onClick={() => setOpen(open === index ? undefined : index)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg py-3 text-left">
                  <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                    <span className="block min-w-0 truncate text-[17px] font-semibold sm:flex-1">{calendar.name}</span>
                    <span className="block text-[15px] text-ink-soft sm:w-72">
                      {current ? (
                        <>
                          {shortDay(current.start)} to {shortDay(addDays(current.end, -1))}: {inMonth.filter((post) => post.posted).length} of {inMonth.length} posted
                        </>
                      ) : calendar.ended ? (
                        "Old client, saved as inactive"
                      ) : (
                        `Month ended on ${shortDay(addDays(calendar.months.findLast((month) => month.status === "completed")!.end, -1))}`
                      )}
                    </span>
                    <span className="block text-[15px] text-ink-faint sm:w-40 sm:text-right">
                      {many(calendar.posts.length, "post")}
                      {calendar.months.length > 1 && `, ${calendar.months.length} months`}
                      {here && <span className="block font-medium text-blue">Already here: will match this file</span>}
                    </span>
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 text-ink-faint transition-transform", open === index && "rotate-180")} aria-hidden />
                </button>
              </div>
              {open === index && <Posts calendar={calendar} now={now} old={old} />}
            </li>
          );
        })}
      </ul>

      {unticked > 0 && (
        <section className="mt-5 rounded-3xl border bg-surface p-4 sm:p-5">
          <h3 className="font-bold">{many(unticked, "post")} from finished months {unticked === 1 ? "was" : "were"} never ticked</h3>
          <div className="mt-3">
            <Choices
              name="Old posts without a tick"
              value={old}
              options={[
                ["cancelled", "They were not posted"],
                ["posted", "They were posted"],
              ]}
              onPick={setOld}
            />
          </div>
        </section>
      )}
      {unread.length > 0 && (
        <p className="mt-4 text-[15px] text-ink-soft">Left out, because {unread.length === 1 ? "it has" : "they have"} no posts to read: {unread.join(", ")}.</p>
      )}
      <ConfirmBar left={0} label={`${chosen.length && chosen.every(({ id }) => id) ? "Update" : "Add"} ${many(chosen.length, "client")}, ${many(posts, "post")}`} busy={busy} problem={problem} disabled={!chosen.length} onConfirm={save} />
    </>
  );
}

function Posts({ calendar, now, old }: { calendar: Calendar; now: string; old: OldUnticked }) {
  return (
    <div className="border-t bg-ground/60 px-4 py-2 sm:px-6">
      <ul className="divide-y divide-line">
        {calendar.posts.map((post, index) => {
          const Icon = TYPE_ICON[post.type];
          return (
            <li key={index} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-[15px]">
              <span className="w-24 shrink-0 text-ink-soft">{dayName(post.date)}</span>
              <span className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                <Icon className="size-4 shrink-0 text-ink-faint" aria-label={text.postTypes[post.type].one} />
                <span className={cn("truncate", !post.topic && "text-ink-faint")}>{post.topic ?? "No topic yet"}</span>
              </span>
              {post.madeBy && <span className="text-ink-faint">{post.madeBy}</span>}
              {(post.assetUrl || post.liveUrl) && (
                <a href={post.assetUrl ?? post.liveUrl ?? ""} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                  Link
                </a>
              )}
              <StatusBadge status={statusOf(post, calendar, now, old)} />
            </li>
          );
        })}
      </ul>
      {calendar.wrongDays.length > 0 && (
        <p className="py-3 text-[15px] font-medium text-amber">
          Check your Excel. {calendar.wrongDays[0]}.{calendar.wrongDays.length > 1 && ` The same is true for ${many(calendar.wrongDays.length - 1, "more row")}.`} The date is used.
        </p>
      )}
      {calendar.undated.length > 0 && (
        <p className="py-3 text-[15px] text-ink-soft">
          Left out, because the date is missing: row {calendar.undated.join(", ")}.
        </p>
      )}
    </div>
  );
}
