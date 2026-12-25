"use client";

import { CalendarCheck, CalendarClock, ChevronDown, CirclePause } from "lucide-react";
import { useState } from "react";
import { useSubmit } from "@/components/app/form";
import { PackageEditor } from "@/components/clients/package-editor";
import { finish, FormDialog, typed } from "@/components/payments/dialogs";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Menu, MenuItem } from "@/components/ui/menu";
import { api, ApiError } from "@/lib/api";
import type { ClientView } from "@/lib/clients";
import { cycleEnd } from "@/lib/cycles";
import { addDays, endsIn, longDay, shortDay } from "@/lib/dates";
import { renewalOf, type RenewalState } from "@/lib/renewal";
import { cn } from "@/lib/utils";

type Props = { client: ClientView; owner: boolean; now: string };
type Open = "renew" | "pause" | "stop";

/** Month-end choices. Only the owner decides; everyone else sees where things stand. */
export function Renewal({ client, owner, now }: Props) {
  const [open, setOpen] = useState<Open>();
  const found = renewalOf(client.status, client.cycles, now);
  if (!found) return null;
  const { state, last, next } = found;
  const lastDay = longDay(addDays(last.end, -1));
  const over = last.end <= now;

  const words: Record<Exclude<RenewalState, "early">, [title: string, note: string]> = {
    soon: [`This month ends ${endsIn(last.end, now)}`, owner ? "Renew for another month, or pause or stop after it ends." : "Waiting for the owner to renew."],
    undecided: [
      "Renewal not decided",
      `The month ended on ${lastDay}. ${owner ? "Nothing is charged until you renew." : "Waiting for the owner to renew."}`,
    ],
    renewed: ["Renewed", next ? `The next month runs ${shortDay(next.start)} to ${longDay(addDays(next.end, -1))}.` : ""],
    pausing: ["Pauses after this month", `Work goes on until ${lastDay}. Then no new month starts.`],
    stopping: ["Stops after this month", `Work goes on until ${lastDay}. Then the client becomes inactive.`],
    paused: ["Paused", `The last month ended on ${lastDay}.`],
    inactive: ["Inactive", `The last month ended on ${lastDay}. All history is kept.`],
  };
  const back = state === "paused" || state === "inactive";
  const ended = state === "pausing" || state === "stopping";
  const renewLabel = state === "renewed" ? "Edit renewal" : back ? "Start again" : ended ? "Renew instead" : "Renew";
  const choices = (
    <>
      {state !== "pausing" && !back && <MenuItem onSelect={() => setOpen("pause")}>{over ? "Pause this client" : "Pause after this month"}</MenuItem>}
      {state !== "stopping" && state !== "inactive" && (
        <MenuItem danger onSelect={() => setOpen("stop")}>
          {over ? "Stop this client" : "Stop after this month"}
        </MenuItem>
      )}
    </>
  );
  const urgent = state === "undecided";
  const Icon = state === "renewed" ? CalendarCheck : back || ended ? CirclePause : CalendarClock;

  return (
    <>
      {state === "early" ? (
        owner && (
          <div className="mb-3 sm:absolute sm:top-0 sm:right-0 sm:mb-0">
            <Menu
              trigger={
                <Button look="plain">
                  Renew or stop <ChevronDown aria-hidden />
                </Button>
              }
            >
              <MenuItem onSelect={() => setOpen("renew")}>Renew early</MenuItem>
              {choices}
            </Menu>
          </div>
        )
      ) : (
        <section
          aria-label="Renewal"
          className={cn("mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl p-4 sm:px-5", urgent ? "bg-brand-wash" : state === "soon" ? "bg-amber-wash" : "border bg-surface")}
        >
          <Icon className={cn("size-6 shrink-0", urgent ? "text-brand" : state === "soon" ? "text-amber" : state === "renewed" ? "text-green" : "text-ink-faint")} aria-hidden />
          <div className="min-w-0 flex-1 basis-52">
            <h2 className="text-lg leading-snug font-bold">{words[state][0]}</h2>
            <p className="text-ink-soft">{words[state][1]}</p>
          </div>
          {owner && (
            <div className="flex gap-2 max-sm:w-full">
              <Button look={urgent || state === "soon" ? "primary" : "plain"} className="max-sm:flex-1" onClick={() => setOpen("renew")}>
                {renewLabel}
              </Button>
              {state !== "inactive" && (
                <Menu
                  trigger={
                    <Button look={urgent || state === "soon" ? "plain" : "quiet"} className="max-sm:flex-1">
                      {back ? "Stop" : "Pause or stop"} <ChevronDown aria-hidden />
                    </Button>
                  }
                >
                  {choices}
                </Menu>
              )}
            </div>
          )}
        </section>
      )}
      {open === "renew" && <RenewDialog client={client} state={state} now={now} last={last} next={next} onClose={() => setOpen(undefined)} />}
      {(open === "pause" || open === "stop") && (
        <EndDialog client={client} decision={open} lastDay={last.end > now ? lastDay : null} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}

type Month = ClientView["cycles"][number];
function RenewDialog({ client, state, now, last, next, onClose }: { client: ClientView; state: RenewalState; now: string; last: Month; next?: Month; onClose: () => void }) {
  const planned = next?.start ?? last.end;
  const plannedEnd = next?.end ?? cycleEnd(planned, client.billingDay);
  // A paused client, or one left undecided for over a month, starts from today unless changed.
  const fresh = state === "paused" || state === "inactive" || plannedEnd <= now;
  const first = fresh ? (last.end > now ? last.end : now) : planned;
  const [start, setStart] = useState(first);
  const [endDate, setEnd] = useState<string>();
  const [due, setDue] = useState<string>();
  const [pack, setPack] = useState(client.package);
  const end = endDate ?? (start === planned ? plannedEnd : start ? cycleEnd(start) : "");
  const dueDate = due ?? (start ? addDays(start, client.terms?.dueDays ?? 0) : "");
  const form = useSubmit(async (data) => {
    await api("POST", `/api/clients/${client.id}/renew`, { startDate: start, endDate: end, dueDate, package: pack, price: data.get("price") });
    finish(state === "renewed" ? "Renewal changed" : `${client.name} renewed`, onClose);
  });
  return (
    <FormDialog
      title={state === "renewed" ? "Edit renewal" : `Renew ${client.name}`}
      note="Check the next month. The package and price are also used for the months after it."
      form={{ ...form, error: form.error ?? form.fields.package }}
      action={state === "renewed" ? "Save changes" : "Renew"}
      onClose={onClose}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First day" type="date" name="startDate" min={last.end} value={start} error={form.fields.startDate}
          onChange={(event) => (setStart(event.target.value), setEnd(undefined), setDue(undefined))} />
        <Field label="Renewal date" type="date" name="endDate" min={start} value={end} error={form.fields.endDate} onChange={(event) => setEnd(event.target.value)} />
        <Field label="Price a month (₹)" name="price" inputMode="decimal" autoComplete="off" placeholder="20,000" defaultValue={typed(client.terms?.price)} error={form.fields.price} />
        <Field label="Payment due" type="date" name="dueDate" min={start} value={dueDate} error={form.fields.dueDate} onChange={(event) => setDue(event.target.value)} />
      </div>
      <fieldset>
        <legend className="mb-2 text-[15px] font-semibold">Package</legend>
        <PackageEditor value={pack} onChange={setPack} />
      </fieldset>
    </FormDialog>
  );
}

function EndDialog({ client, decision, lastDay, onClose }: { client: ClientView; decision: "pause" | "stop"; lastDay: string | null; onClose: () => void }) {
  const [started, setStarted] = useState(false);
  const form = useSubmit(async () => {
    try {
      await api("POST", `/api/clients/${client.id}/end`, { decision, confirm: started });
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "NEXT_MONTH_HAS_WORK") throw error;
      return setStarted(true);
    }
    finish(decision === "pause" ? "Pause saved" : "Stop saved", onClose);
  });
  const when = lastDay ? `The current month runs until ${lastDay}. ` : "";
  return (
    <FormDialog
      title={`${decision === "pause" ? "Pause" : "Stop"} ${client.name}?`}
      note={
        started
          ? "Work has already started on the next month. Those posts will be cancelled and kept in the last month, so nothing is lost."
          : when + (decision === "pause" ? "No new month starts until you start it again." : "Then the client becomes inactive. History and unpaid balances are kept.")
      }
      form={form}
      action={started ? "Cancel those posts and continue" : decision === "pause" ? "Pause client" : "Stop client"}
      danger={decision === "stop" || started}
      onClose={onClose}
    />
  );
}
