"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { announceChange } from "@/components/app/live";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import { addDays, shortDay } from "@/lib/dates";
import type { KnownClient } from "@/lib/import";
import { formatMoney } from "@/lib/money";
import { plain, type Grid } from "@/lib/sheet";
import { text } from "@/lib/text";
import { planTracker, readTracker, trackerRequest, type TrackerPlan } from "@/lib/tracker";
import { cn } from "@/lib/utils";
import { Choices, ConfirmBar, Finished, Notice } from "./parts";

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const sum = (plans: TrackerPlan[], pick: (plan: TrackerPlan) => number) => plans.reduce((total, plan) => total + pick(plan), 0);
const left = (plan: TrackerPlan) => Math.max(0, (plan.price ?? 0) - plan.before - plan.add);

/** One row per client, as in the sheet. One button saves every fee and payment. */
export function TrackerImport({ grids, tab, known, now }: { grids: Grid[]; tab: number; known: KnownClient[]; now: string }) {
  const rows = useMemo(() => readTracker(grids[tab], now) ?? [], [grids, tab, now]);
  const [picks, setPicks] = useState<Record<number, string>>({});
  const [skipped, setSkipped] = useState(new Set<number>());
  const [later, setLater] = useState<"due" | "empty">("due");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<{ clients: number; paid: number }>();
  // One id for each row, so pressing the button twice cannot record money twice.
  const ids = useRef(new Map<number, string>());

  // Rows left out must not take a client away from another row.
  const plans = planTracker(rows.filter((row) => !skipped.has(row.row)), known, picks, now);
  const good = plans.filter((plan) => !plan.problem);
  const newer = sum(good, (plan) => plan.later);
  const log = grids.find((grid) => plain(grid.name) === "paymentlog" && grid.rows.filter((row) => row.some((cell) => cell.text)).length > 1);

  async function save() {
    setBusy(true);
    setProblem(undefined);
    const idFor = (row: number) => {
      if (!ids.current.has(row)) ids.current.set(row, crypto.randomUUID());
      return ids.current.get(row)!;
    };
    try {
      const { count } = await api<{ count: number }>("POST", "/api/import/tracker", trackerRequest(good, later === "due", idFor));
      setDone({ clients: count, paid: sum(good, (plan) => plan.add) });
      announceChange();
      window.scrollTo({ top: 0 });
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  if (done)
    return (
      <Finished title={`${many(done.clients, "client")} saved`} note={done.paid ? `${formatMoney(done.paid)} received was recorded.` : "No new payments were in the sheet."}>
        <Button asChild>
          <Link href="/payments">See payments</Link>
        </Button>
      </Finished>
    );
  return (
    <>
      <h2 className="text-xl font-bold">{many(rows.length, "client")} found in this payment sheet</h2>
      <p className="mb-4 text-ink-soft">Check the names and amounts, then press the button. Untick a client to leave them out.</p>
      <dl className="mb-4 grid grid-cols-3 rounded-3xl border bg-surface py-4 text-center">
        {(
          [
            ["Monthly fees", sum(good, (plan) => plan.price ?? 0)],
            ["Received", sum(good, (plan) => plan.before + plan.add)],
            ["Still due", sum(good, left)],
          ] as const
        ).map(([label, amount]) => (
          <div key={label} className="flex flex-col-reverse border-line px-2 not-first:border-l">
            <dt className="text-sm text-ink-soft sm:text-[15px]">{label}</dt>
            <dd className="text-lg font-bold tabular-nums sm:text-2xl">{formatMoney(amount)}</dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border bg-surface">
        {rows.map((source) => {
          const plan = plans.find((item) => item.source.row === source.row);
          return (
            <Row
              key={source.row}
              name={source.name}
              plan={plan}
              known={known}
              picked={picks[source.row]}
              onInclude={() => setSkipped((all) => (all.has(source.row) ? new Set([...all].filter((row) => row !== source.row)) : new Set([...all, source.row])))}
              onPick={(id) => setPicks((all) => ({ ...all, [source.row]: id }))}
            />
          );
        })}
      </ul>
      <p className="mt-3 text-[15px] text-ink-soft">The sheet has no payment dates, so the due date is used. You can correct any payment later.</p>
      {newer > 0 && (
        <section className="mt-5 rounded-3xl border bg-surface p-4 sm:p-5">
          <h3 className="font-bold">
            {many(newer, "newer month")} {newer === 1 ? "is" : "are"} not in this sheet. What about {newer === 1 ? "it" : "them"}?
          </h3>
          <p className="text-[15px] text-ink-soft">These are the months these clients started after the one in the sheet.</p>
          <div className="mt-3">
            <Choices
              name="Newer months"
              value={later}
              options={[
                ["due", `Same fee, not paid yet (${formatMoney(sum(good, (plan) => plan.later * (plan.source.fee ?? 0)))})`],
                ["empty", "Leave the price empty"],
              ]}
              onPick={setLater}
            />
          </div>
        </section>
      )}
      {log && (
        <div className="mt-4">
          <Notice>The “{log.name}” tab is not read. Received amounts come from “{grids[tab].name}”.</Notice>
        </div>
      )}
      <ConfirmBar left={0} label={`Save ${many(good.length, "client")}`} busy={busy} problem={problem} disabled={!good.length} onConfirm={save} />
    </>
  );
}

function Row({ name, plan, known, picked, onInclude, onPick }: { name: string; plan?: TrackerPlan; known: KnownClient[]; picked?: string; onInclude: () => void; onPick: (id: string) => void }) {
  const same = plan?.client && plain(plan.client.name) === plain(name) && !picked;
  const amount = (label: string, value: string, strong?: boolean) => (
    <span className="leading-snug">
      <span className="block text-sm text-ink-faint">{label}</span>
      <span className={cn("font-medium tabular-nums", strong && "font-semibold text-brand-deep")}>{value}</span>
    </span>
  );
  return (
    <li className={cn("flex items-start gap-1 py-3 pr-4 pl-2 sm:pl-3", !plan && "bg-ground")}>
      <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
        <input type="checkbox" checked={Boolean(plan)} aria-label={`Include ${name}`} onChange={onInclude} className="size-5 accent-ink" />
      </label>
      <div className="grid min-w-0 flex-1 items-start gap-x-4 gap-y-2.5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,2fr)]">
        <div className="min-w-0 pt-2">
          <p className="text-[17px] font-semibold break-words">{name}</p>
          {plan && !same && (
            <label className="mt-1 flex items-center gap-2 text-[15px] text-ink-soft">
              <span className="shrink-0">Goes to</span>
              <select value={plan.client?.id ?? "new"} onChange={(event) => onPick(event.target.value)} aria-label={`Client in the app for ${name}`} className={cn(inputStyle, "h-11 min-w-0 truncate px-3 text-[15px] font-semibold")}>
                <option value="new">New client</option>
                {known.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {plan?.source.note && <p className="mt-0.5 text-[15px] break-words text-ink-soft">Note: {plan.source.note}</p>}
        </div>
        {!plan ? (
          <p className="text-ink-faint">Left out</p>
        ) : plan.problem ? (
          <p className="font-medium text-amber">Left out. {plan.problem}</p>
        ) : (
          <div className="grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-[1.5fr_1fr_1.2fr_1fr]">
            <span className="leading-snug max-sm:col-span-3">
              <span className="block text-sm text-ink-faint">Month</span>
              <span className="font-medium">
                {shortDay(plan.month!.start)} to {shortDay(addDays(plan.month!.end, -1))}
              </span>
            </span>
            {amount("Fee", plan.price === null ? "Not set" : formatMoney(plan.price))}
            <span className="leading-snug">
              {amount("Received", formatMoney(plan.before + plan.add))}
              <span className="block text-sm text-ink-faint">{plan.add ? [plan.source.method !== "other" && text.methods[plan.source.method], shortDay(plan.paidOn)].filter(Boolean).join(", ") : plan.before ? "Already in the app" : ""}</span>
            </span>
            {amount("Still due", formatMoney(left(plan)), left(plan) > 0)}
            {plan.source.fee !== null && plan.price !== plan.source.fee && (
              <p className="col-span-full text-[15px] text-amber">The app has a different price for this month. It stays as it is.</p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
