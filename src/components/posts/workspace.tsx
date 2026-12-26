"use client";

import { CalendarDays, Columns3, ListFilter, ListPlus, Plus, Rows3, Table2, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { POST_TYPES } from "@/lib/cycles";
import { flagOf, isDone, type ClientOption, type Person, type PostRow } from "@/lib/posts";
import { POST_STATUSES } from "@/lib/status";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { BoardView } from "./board-view";
import { BulkBar } from "./bulk-bar";
import { CalendarView } from "./calendar-view";
import { NewPost } from "./new-post";
import { DateButton } from "./parts";
import { PlanMonth } from "./plan-month";
import { PostSheet, useOpenPost } from "./post-sheet";
import { SheetView } from "./sheet-view";
import { TableView } from "./table-view";
import { usePosts } from "./use-posts";

const VIEWS = { sheet: ["Sheet", Table2], table: ["List", Rows3], calendar: ["Calendar", CalendarDays], board: ["Board", Columns3] } as const;
type View = keyof typeof VIEWS;
const FILTERS = ["person", "type", "status", "day"] as const;

type Props = {
  posts: PostRow[];
  from: string;
  /** The first day after the range. */
  to: string;
  now: string;
  people: Person[];
  clients: ClientOption[];
  /** Set on a client's own page. */
  clientId?: string;
  defaultView: View;
  /** Placed at the start of the toolbar, such as the month switcher. */
  lead?: ReactNode;
};

/** Sheet, list, calendar and board over the same posts, with shared filters, selection and post panel. */
export function Workspace({ posts: server, from, to, now, people, clients: active, clientId, defaultView, lead }: Props) {
  const { posts, actions, dialog } = usePosts(server);
  const clients = clientId ? active.filter((client) => client.id === clientId) : active;
  const query = useSearchParams();
  const opened = useOpenPost();
  const [selected, setSelected] = useState(new Set<string>());
  const [selecting, setSelecting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showFinished, setShowFinished] = useState(false);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(false);

  const filter = (name: (typeof FILTERS)[number]) => query.get(name) ?? "";
  const lateOnly = query.get("late") === "1";
  const used = FILTERS.filter((name) => filter(name)).length;
  // A link to late or filtered posts means a list. Otherwise it opens like the Excel file, one client at a time.
  const view: View = Object.hasOwn(VIEWS, query.get("view") ?? "") ? (query.get("view") as View) : lateOnly || used ? "table" : defaultView;
  const tabs = clientOptions(clients, posts);
  const client = clientId ?? (query.get("client") || (view === "sheet" ? (tabs[0]?.[0] ?? "") : ""));
  function set(values: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [name, value] of Object.entries(values)) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    window.history.replaceState(null, "", url);
  }

  const matching = posts.filter(
    (post) =>
      (!client || post.clientId === client) &&
      (!filter("person") || (post.assigneeId ?? "none") === filter("person")) &&
      (!filter("type") || post.type === filter("type")) &&
      (!filter("status") || post.status === filter("status")) &&
      (!filter("day") || post.date === filter("day")),
  );
  const inRange = (post: PostRow) => post.date >= from && post.date < to;
  const empty = matching.filter((post) => inRange(post) && post.status === "idea" && !post.topic && post.date >= now).sort((a, b) => a.date.localeCompare(b.date));
  const late = matching.filter((post) => flagOf(post, now) === "late");
  // Late work shows whichever month it is from, so it cannot be missed.
  const all = lateOnly ? late : matching.filter(inRange);
  // The table starts with the work that is left. Finished posts from earlier days are one tap away.
  const finished = all.filter((post) => isDone(post.status) && post.date < now);
  const folds = view === "table" && finished.length > 0 && finished.length < all.length && !filter("status") && !filter("day");
  const finishedHidden = folds && !showFinished;
  const shown = finishedHidden ? all.filter((post) => !finished.includes(post)) : all;
  const elsewhere = lateOnly && view === "calendar" ? late.filter((post) => !inRange(post)).length : 0;
  const chosen = new Set(shown.filter((post) => selected.has(post.id)).map((post) => post.id));
  const open = (post: PostRow) => opened.open(post);
  const common = { posts: shown, now, actions, onOpen: open, showClient: !clientId };

  const pick = (name: (typeof FILTERS)[number], label: string, all: string, options: [string, string][]) => (
    <label className="min-w-0 lg:w-40">
      <span className="sr-only">{label}</span>
      <select
        value={filter(name)}
        onChange={(event) => set({ [name]: event.target.value })}
        className={cn(inputStyle, "h-11 truncate px-3 text-[15px]", filter(name) && "border-ink font-semibold")}
      >
        <option value="">{all}</option>
        {options.map(([value, option]) => (
          <option key={value} value={value}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );

  const openTab = (id: string) => set({ client: id, view: id ? (view === "table" ? "sheet" : view) : view === "sheet" ? "table" : view, late: "" });

  return (
    <>
      {!clientId && tabs.length > 0 && (
        <>
          <label className="mb-3 block sm:hidden">
            <span className="sr-only">Client</span>
            <select value={client} onChange={(event) => openTab(event.target.value)} className={cn(inputStyle, "h-12 truncate px-3.5 text-[17px] font-bold")}>
              <option value="">All clients</option>
              {tabs.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div role="group" aria-label="Client" className="mb-4 flex flex-wrap gap-1.5 max-sm:hidden">
            {[["", "All clients"], ...tabs].map(([id, name]) => (
              <button
                key={id}
                aria-pressed={client === id}
                onClick={() => openTab(id)}
                className="min-h-11 max-w-64 truncate rounded-xl border bg-surface px-3.5 text-[15px] font-semibold text-ink-soft hover:border-line-strong aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
              >
                {name}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {lead}
        <div role="group" aria-label="View" className="flex rounded-xl border bg-surface max-sm:w-full">
          {(Object.keys(VIEWS) as View[]).map((key) => {
            const [label, Icon] = VIEWS[key];
            return (
              <button
                key={key}
                aria-pressed={view === key}
                onClick={() => set({ view: key })}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-ink-soft aria-pressed:bg-ink aria-pressed:text-white"
              >
                <Icon className="size-4.5 max-2xl:hidden" aria-hidden /> {label}
              </button>
            );
          })}
        </div>
        {(late.length > 0 || lateOnly) && (
          <button
            aria-pressed={lateOnly}
            onClick={() => set(lateOnly ? { late: "" } : { late: "1", ...(view === "sheet" && { view: "table", client }) })}
            className="min-h-11 rounded-xl border bg-surface px-3.5 text-[15px] font-semibold text-brand-deep aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
          >
            Late ({late.length})
          </button>
        )}
        {view !== "sheet" && <Button look="plain" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)} className="px-3.5">
          <ListFilter aria-hidden /> Filter{used > 0 && ` (${used})`}
        </Button>}
        {view === "table" && shown.length > 0 && (
          <Button look="quiet" aria-pressed={selecting} onClick={() => (setSelecting(!selecting), setSelected(new Set()))} className="px-3 xl:hidden">
            {selecting ? "Done" : "Select"}
          </Button>
        )}
        <span className="flex gap-2 max-sm:w-full lg:ml-auto">
          {empty.length > 0 && (
            <Button look="plain" onClick={() => setPlanning(true)} className="max-sm:flex-1">
              <ListPlus aria-hidden /> Add topics ({empty.length})
            </Button>
          )}
          <Button onClick={() => setAdding(true)} disabled={!clients.length} className="max-sm:flex-1">
            <Plus aria-hidden /> New post
          </Button>
        </span>
      </div>
      <div className={cn("mb-5 grid grid-cols-2 gap-2 lg:flex lg:flex-wrap", (!filtersOpen || view === "sheet") && "hidden lg:hidden")}>
          {pick("person", "Person", "Everyone", [["none", "Unassigned"], ...people.map((person): [string, string] => [person.id, person.name])])}
          {pick("type", "Post type", "All types", POST_TYPES.map((type) => [type, text.postTypes[type].many]))}
          {pick("status", "Status", "All statuses", POST_STATUSES.map((status) => [status, text.status[status]]))}
          <DateButton
            value={filter("day") || null}
            label="Show one day"
            empty="Any day"
            min={from}
            before={to}
            onPick={(day) => set({ day })}
            className={cn(inputStyle, "h-11 min-w-28 px-3 text-[15px]", filter("day") && "border-ink font-semibold")}
          />
          {used > 0 && (
            <Button look="quiet" onClick={() => set(Object.fromEntries(FILTERS.map((name) => [name, ""])))}>
              <X aria-hidden /> Clear filters
            </Button>
          )}
        </div>

      {elsewhere > 0 && (
        <p className="mb-4 rounded-2xl bg-amber-wash px-4 py-2 font-medium">
          {elsewhere} more late {elsewhere === 1 ? "post is" : "posts are"} outside these dates.{" "}
          <button onClick={() => set({ view: "table" })} className="min-h-11 font-semibold underline underline-offset-4">
            See {elsewhere === 1 ? "it" : "them"} in the list
          </button>
        </p>
      )}
      {folds && (
        <Button look="quiet" className="mb-2 -ml-2 px-3" onClick={() => setShowFinished(!showFinished)}>
          {showFinished ? "Hide" : "Show"} {finished.length} finished {finished.length === 1 ? "post" : "posts"} from earlier
        </Button>
      )}
      {view === "table" && shown.length === 0 ? (
        <div className="rounded-3xl border bg-surface px-6 py-14 text-center">
          <h2 className="text-xl font-bold">{lateOnly ? "Nothing is late" : used ? "No posts match these filters" : "No posts in this month"}</h2>
          <p className="mt-1 text-ink-soft">
            {lateOnly ? "Every post is on time or finished." : used ? "Clear a filter to see more." : "Post slots appear when a client is added or renewed."}
          </p>
        </div>
      ) : view === "sheet" ? (
        <SheetView
          posts={posts.filter((post) => post.clientId === client && inRange(post))}
          {...daysOf(clients.find((item) => item.id === client), from, to)}
          clientId={client}
          canAdd={clients.some((item) => item.id === client)}
          now={now}
          people={people}
          actions={actions}
          onOpen={open}
        />
      ) : view === "table" ? (
        <TableView {...common} people={people} chosen={chosen} onChoose={setSelected} selecting={selecting} />
      ) : view === "calendar" ? (
        <CalendarView {...common} from={from} to={to} />
      ) : (
        <BoardView {...common} />
      )}

      {view === "table" && chosen.size > 0 && <BulkBar chosen={shown.filter((post) => chosen.has(post.id))} people={people} now={now} onClear={() => setSelected(new Set())} />}
      {planning && <PlanMonth slots={empty} people={people} showClient={!clientId} onClose={() => setPlanning(false)} />}
      {adding && (
        <NewPost
          clients={clients}
          people={people}
          clientId={client || undefined}
          date={filter("day") || (now >= from && now < to ? now : from)}
          onClose={() => setAdding(false)}
        />
      )}
      <PostSheet id={opened.id} row={posts.find((post) => post.id === opened.id)} onClose={opened.close} manages people={people} now={now} />
      {dialog}
    </>
  );
}

/** Only the days of the client's own months, like their tab in Excel. */
const daysOf = (client: ClientOption | undefined, from: string, to: string) => ({
  from: client?.from && client.from > from ? client.from : from,
  to: client?.to && client.to < to ? client.to : to,
});

/** Paused clients cannot get new posts, but their existing ones can still be found. */
function clientOptions(clients: ClientOption[], posts: PostRow[]): [string, string][] {
  const names = new Map(clients.map((client) => [client.id, client.name]));
  for (const post of posts) names.set(post.clientId, post.clientName);
  return [...names].sort((a, b) => a[1].localeCompare(b[1]));
}
