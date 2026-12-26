"use client";

import { CalendarClock, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Clock, Hourglass, IndianRupee, Search, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Band, BandMeter } from "@/components/app/band";
import { PageHeader } from "@/components/app/page-header";
import { ClientLogo } from "@/components/clients/client-logo";
import { PayBadge } from "@/components/payments/pay-status";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import { inputStyle } from "@/components/ui/field";
import { hasTodo, REASONS, reasonsFor, TODOS, type MoneyNow, type Overview, type Todo } from "@/lib/dashboard";
import { ago, endsIn, longDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
type Line = { icon: LucideIcon; urgent?: boolean; say: (clients: Overview[]) => string; button: string; href?: string };
/** One line of the to-do list. Without a link, the line narrows the client list below. */
const LINES: Record<Todo, Line> = {
  undecided: { icon: CalendarClock, urgent: true, say: (list) => `${count(list.length, "client")} to renew or stop`, button: "Decide" },
  overdue: { icon: IndianRupee, urgent: true, say: (list) => `${formatMoney(sum(list, (client) => client.overdue))} to collect`, button: "See payments", href: "/payments?status=overdue" },
  late: { icon: CircleAlert, urgent: true, say: (list) => `${count(sum(list, (client) => client.late), "post")} late`, button: "See posts", href: "/content?late=1" },
  soon: { icon: CalendarClock, say: (list) => `${count(list.length, "month")} ending this week`, button: "Renew" },
  risk: { icon: Clock, say: (list) => `${count(sum(list, (client) => client.risk), "post")} to finish in the next 2 days`, button: "See posts", href: "/content" },
  waiting: { icon: Hourglass, say: (list) => `${count(sum(list, (client) => client.waiting), "post")} waiting for the client`, button: "See posts", href: "/content?status=sent_to_client" },
  unpriced: { icon: CircleHelp, say: (list) => `${count(list.length, "client")} without a price`, button: "Add prices", href: "/payments?status=unset" },
};
const sum = (clients: Overview[], pick: (client: Overview) => number) => clients.reduce((total, client) => total + pick(client), 0);
/** "Corner Cafe, Harbour Books and 3 more" */
const names = (clients: Overview[]) => {
  const shown = clients.slice(0, clients.length === 4 ? 4 : 3).map((client) => client.name);
  const rest = clients.length - shown.length;
  return rest ? `${shown.join(", ")} and ${rest} more` : shown.join(", ");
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

function greeting(at: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(at)));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

type Props = { clients: Overview[]; money: MoneyNow; name: string; now: string; at: string };

export function Dashboard({ clients, money, name, now, at }: Props) {
  const [focus, setFocus] = useState<Todo>();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("attention");
  const time = Date.parse(at);

  const reasons = new Map(clients.map((client) => [client.id, reasonsFor(client, time)]));
  const todos = TODOS.map((todo) => ({ todo, list: clients.filter((client) => hasTodo(client, todo)) })).filter(({ list }) => list.length);
  const rank = (client: Overview) => (reasons.get(client.id)!.length ? REASONS.indexOf(reasons.get(client.id)![0]) : REASONS.length + (client.status === "active" ? 0 : 1));
  const order: Record<Sort, (a: Overview, b: Overview) => number> = {
    attention: (a, b) => rank(a) - rank(b) || reasons.get(b.id)!.length - reasons.get(a.id)!.length,
    name: () => 0,
    end: (a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || (a.cycle?.end ?? "9").localeCompare(b.cycle?.end ?? "9"),
    due: (a, b) => b.due - a.due,
    late: (a, b) => b.late - a.late,
  };
  const shown = clients
    .filter((client) => (!focus || hasTodo(client, focus)) && client.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(order[sort]);

  if (!clients.length)
    return (
      <>
        <PageHeader title={text.pages.dashboard} />
        <div className="card px-6 py-16 text-center">
          <h2 className="text-xl font-bold">Start with your first client</h2>
          <p className="mx-auto mt-1 mb-6 max-w-sm text-ink-soft">Content, approvals, month end and payments for every client will show here.</p>
          <Button asChild>
            <Link href="/clients/new">Add client</Link>
          </Button>
        </div>
      </>
    );

  const running = clients.filter((client) => client.status === "active" && client.cycle);
  const total = sum(running, (client) => client.cycle!.total);
  const posted = sum(running, (client) => client.cycle!.posted);
  const row = "lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1.1fr)_4rem_3rem_minmax(0,1.3fr)_minmax(0,1.05fr)_1.25rem]";
  return (
    <>
      <Band title={text.pages.dashboard} note={`${greeting(at)}, ${name}. ${longDay(now)}`}>
        <BandMeter value={posted} words={`of ${total} posts are up this month`} share={total ? posted / total : 0} />
        <BandMeter
          value={<CountUp value={money.received} show={formatMoney} />}
          words={money.asked ? `of ${formatMoney(money.asked)} received this month` : "received this month"}
          share={money.asked ? money.received / money.asked : 0}
        />
      </Band>
      <section aria-labelledby="todo" className="mb-8">
        <h2 id="todo" className="mb-3 text-xl font-bold">
          To do
        </h2>
        {!todos.length ? (
          <p className="flex items-center gap-3 card p-5 font-medium">
            <CircleCheck className="size-6 text-green" aria-hidden /> Everything is on track.
          </p>
        ) : (
          <ul className="stagger grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
            {todos.map(({ todo, list }) => {
              const { icon: Icon, urgent, say, button, href } = LINES[todo];
              const to = href ?? (list.length === 1 ? `/clients/${list[0].id}` : undefined);
              const line = (
                <>
                  <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", urgent ? "bg-brand text-white" : "bg-amber-wash text-amber")}>
                    <Icon className="size-5.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className={"block text-[17px] font-semibold"}>{say(list)}</span>
                    <span className="block truncate text-[15px] text-ink-soft">{names(list)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[15px] font-semibold">
                    <span className="max-sm:sr-only">{button}</span> <ChevronRight className="size-5 text-ink-faint transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
                  </span>
                </>
              );
              const style = "card group flex min-h-18 w-full items-center gap-3.5 px-4 py-3 text-left transition duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lift active:translate-y-0 active:scale-[0.99]";
              return (
                <li key={todo} className="lg:last:odd:col-span-2">
                  {to ? (
                    <Link href={to} className={style}>
                      {line}
                    </Link>
                  ) : (
                    <button
                      className={style}
                      onClick={() => {
                        setFocus(todo);
                        setSearch("");
                        document.getElementById("clients")?.scrollIntoView({ block: "start" });
                      }}
                    >
                      {line}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="clients" className="scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <h2 id="clients" className="mr-auto scroll-mt-4 text-xl font-bold">
            Clients <span className="text-base font-semibold text-ink-faint">{clients.filter((client) => client.status === "active").length} active</span>
          </h2>
          {focus && (
            <Button look="plain" className="px-3" onClick={() => setFocus(undefined)}>
              {LINES[focus].say(shown)} <X aria-label="Clear" />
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
          <p className="card p-8 text-center text-ink-soft">No clients match.</p>
        ) : (
          <div className="lg:card">
            <div aria-hidden className={cn("hidden gap-x-4 px-5 py-3 text-sm font-medium text-ink-faint lg:grid", row)}>
              {["Client", "Content", "Waiting", "Late", "Month ends", "Payment"].map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <ul className="stagger space-y-3 lg:space-y-0">
              {/* Rows off the screen are not drawn until needed, which keeps long lists quick on phones. */}
              {shown.map((client) => (
                <li key={client.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_15rem] lg:[contain-intrinsic-size:auto_4.75rem] max-lg:card lg:border-t">
                  <Link
                    href={`/clients/${client.id}`}
                    prefetch={false}
                    className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-3 rounded-2xl p-4 transition-colors hover:bg-sunken focus-visible:-outline-offset-2 sm:grid-cols-3 lg:rounded-none lg:px-5 lg:py-3", row)}
                  >
                    <span className="col-span-full flex min-w-0 items-center gap-3 lg:col-span-1">
                      <ClientLogo name={client.name} logo={client.logo} />
                      <span className="min-w-0 leading-snug">
                        <span className="block truncate text-[17px] font-semibold">{client.name}</span>
                        <span className="block truncate text-sm text-ink-faint">
                          {client.touched ? `Updated ${ago(client.touched.at, time)} by ${client.touched.by}` : "Not updated yet"}
                        </span>
                      </span>
                    </span>
                    <Cell label="Content">
                      {client.cycle ? (
                        <>
                          <strong className="font-semibold">{client.cycle.posted}</strong> of {client.cycle.total} posted
                          <span aria-hidden className="mt-1 block h-1.5 max-w-32 overflow-hidden rounded-full bg-line">
                            <span className="meter bg-green" style={{ width: `${client.cycle.total ? (client.cycle.posted / client.cycle.total) * 100 : 0}%` }} />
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
