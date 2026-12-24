"use client";

import { CalendarClock, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Clock, IndianRupee, Moon, Search, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/app/page-header";
import { ClientLogo } from "@/components/clients/client-logo";
import { PayBadge } from "@/components/payments/pay-status";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { FOCUS, inFocus, REASONS, reasonsFor, type Focus, type Overview, type Reason } from "@/lib/dashboard";
import { ago, addDays, endsIn, longDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const FIT = 6;

const NOTICE: Record<Reason, { icon: LucideIcon; urgent?: boolean; say: (client: Overview, now: string, at: number) => string; href: (id: string) => string }> = {
  undecided: {
    icon: CalendarClock, urgent: true,
    say: (c) => `Renewal not decided. The month ended on ${longDay(addDays(c.cycle!.end, -1))}`,
    href: (id) => `/clients/${id}`,
  },
  overdue: { icon: IndianRupee, urgent: true, say: (c) => `${formatMoney(c.overdue)} overdue`, href: (id) => `/clients/${id}?tab=payments` },
  late: { icon: CircleAlert, urgent: true, say: (c) => `${count(c.late, "post")} late`, href: (id) => `/content?client=${id}&late=1` },
  soon: { icon: CalendarClock, say: (c, now) => `Month ends ${endsIn(c.cycle!.end, now)}. Renew, pause or stop?`, href: (id) => `/clients/${id}` },
  risk: { icon: Clock, say: (c) => `${count(c.risk, "post")} due within 2 days, not approved yet`, href: (id) => `/content?client=${id}` },
  unpriced: { icon: CircleHelp, say: () => "Price not set", href: (id) => `/clients/${id}?tab=payments` },
  quiet: {
    icon: Moon,
    say: (c, _, at) => (c.touched ? `Last work on posts was ${ago(c.touched.at, at)}` : "No work on posts yet"),
    href: (id) => `/clients/${id}`,
  },
};

const SORTS = {
  attention: "Needs attention first",
  name: "Name",
  end: "Month end",
  due: "Amount due",
  late: "Late posts",
} as const;
type Sort = keyof typeof SORTS;

function monthEnd(client: Overview, now: string) {
  if (client.status !== "active" || !client.cycle) return text.clientStatus[client.status];
  if (client.renewal === "undecided") return "Not decided";
  return endsIn(client.cycle.end, now);
}

export function Dashboard({ clients, now, at }: { clients: Overview[]; now: string; at: string }) {
  const [focus, setFocus] = useState<Focus>();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("attention");
  const [allNotices, setAllNotices] = useState(false);
  const time = Date.parse(at);

  const reasons = new Map(clients.map((client) => [client.id, reasonsFor(client, time)]));
  const notices = REASONS.flatMap((reason) => clients.filter((client) => reasons.get(client.id)!.includes(reason)).map((client) => ({ reason, client })));
  const total = (pick: (client: Overview) => number) => clients.reduce((sum, client) => sum + pick(client), 0);
  const cards: Record<Focus, { name: string; value: string | number; hot?: boolean }> = {
    active: { name: "Active clients", value: clients.filter((client) => client.status === "active").length },
    late: { name: "Late posts", value: total((client) => client.late), hot: total((client) => client.late) > 0 },
    waiting: { name: "Waiting for client", value: total((client) => client.waiting) },
    soon: { name: "Ending in 7 days", value: clients.filter((client) => inFocus.soon(client, now)).length },
    due: { name: "Amount due", value: formatMoney(total((client) => client.due)), hot: total((client) => client.overdue) > 0 },
  };
  const rank = (client: Overview) => (reasons.get(client.id)!.length ? REASONS.indexOf(reasons.get(client.id)![0]) : REASONS.length + (client.status === "active" ? 0 : 1));
  const order: Record<Sort, (a: Overview, b: Overview) => number> = {
    attention: (a, b) => rank(a) - rank(b) || reasons.get(b.id)!.length - reasons.get(a.id)!.length,
    name: () => 0,
    end: (a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || (a.cycle?.end ?? "9").localeCompare(b.cycle?.end ?? "9"),
    due: (a, b) => b.due - a.due,
    late: (a, b) => b.late - a.late,
  };
  const shown = clients
    .filter((client) => (!focus || inFocus[focus](client, now)) && client.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(order[sort]);

  if (!clients.length)
    return (
      <>
        <PageHeader title={text.pages.dashboard} />
        <div className="rounded-3xl border bg-surface px-6 py-16 text-center">
          <h2 className="text-xl font-bold">Start with your first client</h2>
          <p className="mx-auto mt-1 mb-6 max-w-sm text-ink-soft">Content, approvals, month end and payments for every client will show here.</p>
          <Button asChild>
            <Link href="/clients/new">Add client</Link>
          </Button>
        </div>
      </>
    );

  const row = "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.15fr)_4.5rem_4rem_minmax(0,1.2fr)_minmax(0,1.35fr)_minmax(0,1.2fr)_1.25rem]";
  return (
    <>
      <PageHeader title={text.pages.dashboard} note={longDay(now)} />
      <div role="group" aria-label="Show in the client list" className="mb-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {FOCUS.map((key) => {
          const card = cards[key];
          return (
            <button
              key={key}
              aria-pressed={focus === key}
              onClick={() => {
                setFocus(focus === key ? undefined : key);
                if (focus !== key) document.getElementById("clients")?.scrollIntoView({ block: "nearest" });
              }}
              className="group rounded-2xl border bg-surface px-4 py-3.5 text-left transition-colors hover:border-line-strong aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white max-sm:last:col-span-2"
            >
              <span className={cn("block text-[1.75rem] leading-tight font-bold tracking-tight tabular-nums", card.hot && "text-brand group-aria-pressed:text-white")}>
                {card.value}
              </span>
              <span className="text-[15px] text-ink-soft group-aria-pressed:text-white/80">{card.name}</span>
            </button>
          );
        })}
      </div>

      <section aria-labelledby="attention" className="mb-8">
        <h2 id="attention" className="mb-3 flex items-baseline gap-2 text-xl font-bold">
          Needs attention {notices.length > 0 && <span className="text-base font-semibold text-ink-faint">{notices.length}</span>}
        </h2>
        {!notices.length ? (
          <p className="flex items-center gap-3 rounded-3xl border bg-surface p-5 font-medium">
            <CircleCheck className="size-6 text-green" aria-hidden /> Everything is on track.
          </p>
        ) : (
          <>
            <ul className="grid gap-px overflow-hidden rounded-3xl border bg-line lg:grid-cols-2">
              {(allNotices ? notices : notices.slice(0, FIT)).map(({ reason, client }) => {
                const { icon: Icon, urgent, say, href } = NOTICE[reason];
                return (
                  <li key={reason + client.id} className="bg-surface lg:last:odd:col-span-2">
                    <Link href={href(client.id)} className="flex min-h-16 items-center gap-3.5 px-4 py-2.5 hover:bg-sunken focus-visible:-outline-offset-2 sm:px-5">
                      <Icon className={cn("size-5.5 shrink-0", urgent ? "text-brand" : "text-amber")} aria-hidden />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block truncate font-semibold">{client.name}</span>
                        <span className={cn("block text-[15px]", urgent ? "text-brand-deep" : "text-ink-soft")}>{say(client, now, time)}</span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
            {notices.length > FIT && (
              <Button look="quiet" className="mt-2 -ml-2" onClick={() => setAllNotices(!allNotices)}>
                {allNotices ? "Show fewer" : `Show all ${notices.length}`}
              </Button>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="clients" className="scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <h2 id="clients" className="mr-auto scroll-mt-4 text-xl font-bold">
            Clients
          </h2>
          {focus && (
            <Button look="plain" className="px-3" onClick={() => setFocus(undefined)}>
              {cards[focus].name} <X aria-label="Clear" />
            </Button>
          )}
          <div className="flex gap-2 max-sm:w-full">
            <label className="relative min-w-0 flex-1 sm:w-56">
              <span className="sr-only">Search clients</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-ink-faint" aria-hidden />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" className={cn(inputStyle, "h-11 pl-9.5")} />
            </label>
            <label className="min-w-0 flex-1 sm:w-56">
              <span className="sr-only">Sort by</span>
              <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className={cn(inputStyle, "h-11 truncate px-3 text-[15px]")}>
                {Object.entries(SORTS).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {!shown.length ? (
          <p className="rounded-3xl border bg-surface p-8 text-center text-ink-soft">No clients match.</p>
        ) : (
          <div className="lg:rounded-3xl lg:border lg:bg-surface">
            <div aria-hidden className={cn("hidden gap-x-4 px-5 py-3 text-sm font-medium text-ink-faint lg:grid", row)}>
              {["Client", "Content", "Waiting", "Late", "Month ends", "Payment", "Last updated"].map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <ul className="space-y-3 lg:space-y-0">
              {/* Rows off the screen are not drawn until needed, which keeps long lists quick on phones. */}
              {shown.map((client) => (
                <li key={client.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_15rem] lg:[contain-intrinsic-size:auto_4.75rem] max-lg:rounded-2xl max-lg:border max-lg:bg-surface lg:border-t">
                  <Link
                    href={`/clients/${client.id}`}
                    prefetch={false}
                    className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-3 rounded-2xl p-4 hover:bg-sunken focus-visible:-outline-offset-2 sm:grid-cols-3 lg:rounded-none lg:px-5 lg:py-3", row)}
                  >
                    <span className="col-span-full flex min-w-0 items-center gap-3 lg:col-span-1">
                      <ClientLogo name={client.name} logo={client.logo} />
                      <span className="min-w-0 truncate text-[17px] font-semibold">{client.name}</span>
                    </span>
                    <Cell label="Content">
                      {client.cycle ? (
                        <>
                          <strong className="font-semibold">{client.cycle.posted}</strong> of {client.cycle.total} posted
                          <span aria-hidden className="mt-1 block h-1.5 max-w-32 overflow-hidden rounded-full bg-line">
                            <span className="block h-full rounded-full bg-green" style={{ width: `${client.cycle.total ? (client.cycle.posted / client.cycle.total) * 100 : 0}%` }} />
                          </span>
                        </>
                      ) : (
                        "No month yet"
                      )}
                    </Cell>
                    <Cell label="Waiting for approval">{client.waiting || <Zero />}</Cell>
                    <Cell label="Late" className={client.late ? "font-semibold text-brand-deep" : ""}>
                      {client.late || <Zero />}
                    </Cell>
                    <Cell label="Month ends" className={client.renewal === "undecided" ? "font-semibold text-brand-deep" : client.renewal === "soon" ? "font-semibold text-amber" : ""}>
                      {monthEnd(client, now)}
                    </Cell>
                    <Cell label="Payment">
                      {client.pay ? <PayBadge status={client.pay} /> : "None"}
                      {client.due > 0 && <span className="mt-0.5 block text-[15px] tabular-nums">{formatMoney(client.due)} due</span>}
                    </Cell>
                    <Cell label="Last updated">
                      {client.touched ? (
                        <>
                          {ago(client.touched.at, time)}
                          <span className="block truncate text-[15px] text-ink-faint">by {client.touched.by}</span>
                        </>
                      ) : (
                        <span className="text-ink-faint">Not yet</span>
                      )}
                    </Cell>
                    <ChevronRight className="hidden size-5 text-ink-faint lg:block" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

const Zero = () => <span className="text-ink-faint">0</span>;
const Cell = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <span className={cn("min-w-0 leading-snug", className)}>
    <span className="block text-sm font-normal text-ink-faint lg:sr-only">{label}</span>
    {children}
  </span>
);
