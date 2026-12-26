"use client";

import { ChevronDown, Download, FileSpreadsheet, IndianRupee, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Band, BandMeter } from "@/components/app/band";
import { PageHeader } from "@/components/app/page-header";
import { ClientLogo } from "@/components/clients/client-logo";
import { ChargeDialog, monthOf, PaymentDialog } from "@/components/payments/dialogs";
import { Balance, PaidBar, PayBadge } from "@/components/payments/pay-status";
import { Button } from "@/components/ui/button";
import { Choices } from "@/components/ui/choices";
import { CountUp } from "@/components/ui/count-up";
import { inputStyle } from "@/components/ui/field";
import { addDays, longDay, monthName } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { isPartPaid, PAY_STATUSES, payState, totalDue, withoutOldUnpriced, type Charge, type Payment, type PayStatus } from "@/lib/payments";
import { saveFile } from "@/lib/read-file";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const PAGE = 50;
const COLUMNS = "gap-x-5 lg:grid-cols-[minmax(0,1.55fr)_6.5rem_minmax(0,1.6fr)_minmax(0,0.95fr)_9.5rem]";

export function PaymentList({ charges, payments, now }: { charges: Charge[]; payments: Payment[]; now: string }) {
  const asked = useSearchParams().get("status");
  const [status, setStatus] = useState<PayStatus | "all">(PAY_STATUSES.find((key) => key === asked) ?? "all");
  const [client, setClient] = useState("");
  const [month, setMonth] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [opened, setOpened] = useState<string>();
  const [paying, setPaying] = useState<Charge>();
  const [pricing, setPricing] = useState<Charge>();

  // Choosing a client or month shows everything, old months without a price too.
  const scope = (client || month ? charges : withoutOldUnpriced(charges)).filter((charge) => (!client || charge.clientId === client) && (!month || charge.start.startsWith(month)));
  const withState = scope.map((charge) => ({ charge, ...payState(charge, now) }));
  // A month can be both overdue and part paid, so it is found under both.
  const fits = (row: (typeof withState)[number], key: PayStatus) => row.status === key || (key === "part" && isPartPaid(row.charge));
  // What needs collecting comes first. The list already runs from newest to oldest.
  const shown = withState
    .filter((row) => status === "all" || fits(row, status))
    .sort((a, b) => PAY_STATUSES.indexOf(a.status) - PAY_STATUSES.indexOf(b.status));
  const overdue = withState.filter((row) => row.status === "overdue").reduce((sum, row) => sum + row.balance, 0);
  const due = totalDue(scope, now);
  const received = scope.reduce((sum, charge) => sum + charge.received, 0);
  /** Saves the months on screen, with real numbers so they can be added up in Excel. */
  async function exportFile() {
    try {
      await saveFile(
        `Payments ${now}.xlsx`,
        "Payments",
        [
          ["Client", "First day", "Last day", "Status", "Price", "Discount", "Received", "Balance", "Due date"],
          ...shown.map(({ charge, status: state, balance }) => [
            charge.clientName, longDay(charge.start), longDay(addDays(charge.end, -1)), text.payStatus[state],
            charge.price === null ? null : charge.price / 100, charge.discount / 100, charge.received / 100,
            charge.price === null ? null : balance / 100, charge.dueDate && longDay(charge.dueDate),
          ]),
        ],
        [28, 13, 13, 14, 12, 12, 12, 12, 13],
      );
    } catch {
      toast.error("The file couldn't be made. Try again.");
    }
  }
  const clients = [...new Map(charges.map((charge) => [charge.clientId, charge.clientName]))].sort((a, b) => a[1].localeCompare(b[1]));
  const months = [...new Set(charges.map((charge) => charge.start.slice(0, 7)))].sort().reverse();
  const select = (label: string, value: string, set: (value: string) => void, all: string, options: [string, string][]) => (
    <label className="min-w-0 flex-1 sm:w-48 sm:flex-none">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => set(event.target.value)} className={cn(inputStyle, "h-11 truncate px-3 text-[15px]", value && "border-ink font-semibold")}>
        <option value="">{all}</option>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );

  if (!charges.length)
    return (
      <>
        <PageHeader title={text.pages.payments} />
        <div className="card px-6 py-16 text-center">
          <IndianRupee className="mx-auto size-9 text-ink-faint" aria-hidden />
          <h2 className="mt-3 text-xl font-bold">No payments yet</h2>
          <p className="mt-1 text-ink-soft">Each client&rsquo;s month appears here once the client is added.</p>
        </div>
      </>
    );
  return (
    <>
      <Band
        title={text.pages.payments}
        action={
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            <Button asChild look="onWine" className="max-sm:flex-1">
              <Link href="/import">
                <FileSpreadsheet aria-hidden /> Import sheet
              </Link>
            </Button>
            <Button look="onWine" onClick={exportFile} disabled={!shown.length} className="max-sm:flex-1">
              <Download aria-hidden /> Export
            </Button>
          </div>
        }
      >
        <BandMeter
          value={<CountUp value={received} show={formatMoney} />}
          words="received"
          share={received + due ? received / (received + due) : 0}
        />
        <dl className="grid grid-cols-2 gap-6">
          {[
            ["Still due", due],
            ["Overdue", overdue],
          ].map(([name, amount]) => (
            <div key={name} className="border-l-2 border-white/20 pl-4">
              <dt className="text-wine-text">{name}</dt>
              <dd className="text-2xl leading-tight font-bold tabular-nums">
                <CountUp value={Number(amount)} show={formatMoney} />
              </dd>
            </div>
          ))}
        </dl>
      </Band>
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <Choices
          label="Payment status"
          value={status}
          onPick={setStatus}
          options={(["all", ...PAY_STATUSES] as const)
            .map((key) => ({ key, name: key === "all" ? "All" : text.payStatus[key], count: key === "all" ? scope.length : withState.filter((row) => fits(row, key)).length }))
            .filter(({ key, count }) => key === "all" || key === status || count)}
        />
        <div className="flex gap-2">
          {select("Client", client, setClient, "All clients", clients)}
          {select("Month", month, setMonth, "All months", months.map((key) => [key, monthName(key)]))}
        </div>
      </div>

      {!shown.length && <p className="card p-8 text-center text-ink-soft">No months match these filters.</p>}
      <div className="lg:card">
      {shown.length > 0 && (
        <div aria-hidden className={cn("hidden px-5 py-3 text-sm font-medium text-ink-faint lg:grid", COLUMNS)}>
          {["Client", "Status", "Received", "Still due"].map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      )}
      <ul className="stagger grid grid-cols-[minmax(0,1fr)] gap-3 md:max-lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:gap-0">
        {shown.slice(0, limit).map(({ charge, status: state }) => {
          const parts = payments.filter((payment) => payment.cycleId === charge.cycleId && !payment.voided);
          const open = opened === charge.cycleId;
          return (
            <li
              key={charge.cycleId}
              className={cn("grid items-center gap-y-3 max-lg:content-start max-lg:card max-lg:p-4 lg:border-t lg:px-5 lg:py-3.5", COLUMNS)}
            >
              <Link href={`/clients/${charge.clientId}?tab=payments`} className="flex min-w-0 items-center gap-3 rounded-lg">
                <ClientLogo name={charge.clientName} logo={charge.clientLogo} />
                <span className="min-w-0 leading-snug">
                  <span className="block truncate text-[17px] font-semibold">{charge.clientName}</span>
                  <span className="block truncate text-[15px] text-ink-soft">{monthOf(charge)}</span>
                </span>
              </Link>
              <span className="flex flex-wrap gap-1.5 lg:flex-col lg:items-start">
                <PayBadge status={state} />
                {state === "overdue" && isPartPaid(charge) && <PayBadge status="part" />}
              </span>
              <div>
                <PaidBar charge={charge} />
                {parts.length > 0 && (
                  <button
                    aria-expanded={open}
                    onClick={() => setOpened(open ? undefined : charge.cycleId)}
                    className="-mb-2 flex min-h-11 items-center gap-1 rounded-lg text-[15px] font-medium text-ink-soft hover:text-ink"
                  >
                    {parts.length === 1 ? "1 payment" : `${parts.length} payments`}
                    <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
                  </button>
                )}
              </div>
              <span className="leading-snug max-lg:order-1">
                <Balance charge={charge} now={now} />
                {charge.dueDate && (state === "due" || state === "part" || state === "overdue") && (
                  <span className={cn("block text-[15px]", state === "overdue" ? "text-brand-deep" : "text-ink-faint")}>
                    {state === "overdue" ? "Was due" : "By"} {longDay(charge.dueDate)}
                  </span>
                )}
              </span>
              <span className="max-lg:order-1 lg:text-right">
                {state === "unset" ? (
                  <Button look="plain" className="max-lg:w-full" onClick={() => setPricing(charge)} aria-label={`Set price: ${charge.clientName}, ${monthOf(charge)}`}>
                    Set price
                  </Button>
                ) : state !== "paid" ? (
                  <Button look="plain" className="px-3.5 max-lg:w-full" onClick={() => setPaying(charge)} aria-label={`Add payment: ${charge.clientName}, ${monthOf(charge)}`}>
                    <Plus aria-hidden /> Add payment
                  </Button>
                ) : null}
              </span>
              {open && (
                <ul aria-label={`Payments from ${charge.clientName}`} className="grid animate-open gap-x-8 rounded-xl bg-sunken px-4 py-1 sm:grid-cols-2 lg:col-span-full xl:grid-cols-3">
                  {parts.map((payment) => (
                    <li key={payment.id} className="py-2.5 leading-snug">
                      <span className="block font-semibold tabular-nums">{formatMoney(payment.amount)}</span>
                      <span className="text-[15px] text-ink-soft">
                        {text.methods[payment.method]} on {longDay(payment.paidOn)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      </div>
      {shown.length > limit && (
        <div className="mt-4 text-center">
          <Button look="plain" onClick={() => setLimit(limit + PAGE * 2)}>
            Show more ({shown.length - limit} left)
          </Button>
        </div>
      )}
      {pricing && <ChargeDialog charge={pricing} now={now} onClose={() => setPricing(undefined)} />}
      {paying && <PaymentDialog charge={paying} now={now} onClose={() => setPaying(undefined)} />}
    </>
  );
}
