"use client";

import { ChevronRight, FileSpreadsheet, Plus, Search, Store } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { ClientLogo } from "@/components/clients/client-logo";
import { Button } from "@/components/ui/button";
import type { ClientRow, ClientStatus } from "@/lib/clients";
import { addDays, daysBetween, endsIn, shortDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const VIEWS = ["all", "active", "paused", "inactive"] as const;
type View = "all" | ClientStatus;

const buttons = (
  <div className="flex flex-wrap justify-center gap-2 max-sm:w-full">
    <Button asChild look="plain" className="max-sm:flex-1">
      <Link href="/import">
        <FileSpreadsheet aria-hidden /> Import Excel
      </Link>
    </Button>
    <Button asChild className="max-sm:flex-1">
      <Link href="/clients/new">
        <Plus aria-hidden /> Add client
      </Link>
    </Button>
  </div>
);

function monthEnd({ status, cycle }: ClientRow, now: string): string {
  if (!cycle) return "";
  if (cycle.end <= now) return status === "active" ? (cycle.decision === "renew" ? "Renewed" : "Renewal not decided") : `Ended ${endsIn(cycle.end, now)}`;
  const word = { pending: "Ends", renew: "Renewed, ends", pause: "Pauses", stop: "Stops" }[cycle.decision];
  return `${word} ${endsIn(cycle.end, now)}`;
}

export function ClientList({ clients, money, now }: { clients: ClientRow[]; money: boolean; now: string }) {
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const shown = clients.filter(
    (client) =>
      (view === "all" || client.status === view) && client.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  if (!clients.length) {
    return (
      <>
        <PageHeader title="Clients" />
        <div className="rounded-3xl border bg-surface px-6 py-16 text-center">
          <Store className="mx-auto size-9 text-ink-faint" aria-hidden />
          <h2 className="mt-3 text-xl font-bold">Add your first client</h2>
          <p className="mx-auto mt-1 mb-6 max-w-sm text-ink-soft">
            Enter their package and start date, and the month of empty post slots is made for you.
          </p>
          {buttons}
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Clients" action={buttons} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="group" aria-label="Show" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
          {VIEWS.map((key) => (
            <button
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 font-medium text-ink-soft transition-colors hover:bg-ink/6 aria-pressed:bg-ink aria-pressed:text-white"
            >
              {key === "all" ? "All" : text.clientStatus[key]}
              <span className="tabular-nums opacity-85">
                {key === "all" ? clients.length : clients.filter((client) => client.status === key).length}
              </span>
            </button>
          ))}
        </div>
        <label className="relative block md:w-72">
          <span className="sr-only">Search clients</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search clients"
            className="h-11 w-full rounded-xl border border-line-strong/60 bg-surface pr-3 pl-10.5 placeholder:text-ink-faint hover:border-line-strong"
          />
        </label>
      </div>

      <div className="overflow-hidden rounded-3xl border bg-surface">
        {!shown.length && (
          <div className="px-6 py-16 text-center">
            <p className="text-lg font-semibold">No clients match</p>
            <Button look="plain" className="mt-4" onClick={() => (setSearch(""), setView("all"))}>
              Show all clients
            </Button>
          </div>
        )}
        <ul className="divide-y divide-line">
          {shown.map((client) => {
            const { cycle } = client;
            const soon = cycle && client.status === "active" && cycle.decision === "pending" && daysBetween(now, cycle.end) <= 7;
            return (
              <li key={client.id}>
                <Link
                  href={`/clients/${client.id}`}
                  className={cn(
                    "grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 p-4 transition-colors hover:bg-sunken focus-visible:-outline-offset-2 lg:px-5",
                    money
                      ? "lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_auto]"
                      : "lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_auto]",
                  )}
                >
                  <ClientLogo name={client.name} logo={client.logo} />
                  <span className="min-w-0 leading-snug">
                    <span className="block truncate text-[17px] font-semibold">{client.name}</span>
                    {client.status !== "active" && <span className="text-[15px] text-ink-faint">{text.clientStatus[client.status]}</span>}
                  </span>
                  <span className="col-start-2 leading-snug lg:col-start-auto">
                    {cycle ? (
                      <>
                        <span className="block font-medium">
                          {shortDay(cycle.start)} to {shortDay(addDays(cycle.end, -1))}
                        </span>
                        <span className={cn("block text-[15px]", soon ? "font-semibold text-brand-deep" : "text-ink-faint")}>
                          {monthEnd(client, now)}
                        </span>
                      </>
                    ) : (
                      <span className="text-ink-faint">No active month</span>
                    )}
                  </span>
                  <span className="col-start-2 lg:col-start-auto">
                    {cycle && (
                      <>
                        <span className="block text-[15px]">
                          <strong className="font-semibold">{cycle.posted}</strong> of {cycle.total} posted
                        </span>
                        <span aria-hidden className="mt-1.5 block h-1.5 max-w-44 overflow-hidden rounded-full bg-line">
                          <span
                            className="block h-full rounded-full bg-green"
                            style={{ width: `${cycle.total ? (cycle.posted / cycle.total) * 100 : 0}%` }}
                          />
                        </span>
                      </>
                    )}
                  </span>
                  {money && (
                    <span className="col-start-2 leading-snug lg:col-start-auto">
                      {client.price == null ? (
                        <span className="font-semibold text-brand-deep">Price not set</span>
                      ) : (
                        <>
                          <span className="font-semibold tabular-nums">{formatMoney(client.price)}</span>
                          <span className="text-[15px] text-ink-faint"> a month</span>
                        </>
                      )}
                      {!!client.due && <span className="block text-[15px] text-ink-soft tabular-nums">{formatMoney(client.due)} due</span>}
                    </span>
                  )}
                  <ChevronRight className="col-start-3 row-start-1 size-5 text-ink-faint lg:col-start-auto lg:row-start-auto" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
