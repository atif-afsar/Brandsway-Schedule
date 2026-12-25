"use client";

import { ChevronDown, Download, FileSpreadsheet, IndianRupee, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import { ClientLogo } from "@/components/clients/client-logo";
import { ChargeDialog, monthOf, PaymentDialog } from "@/components/payments/dialogs";
import { Balance, PaidBar, PayBadge } from "@/components/payments/pay-status";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/components/ui/field";
import { addDays, longDay, monthName } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { isPartPaid, PAY_STATUSES, payState, totalDue, withoutOldUnpriced, type Charge, type Payment, type PayStatus } from "@/lib/payments";
import { saveFile } from "@/lib/read-file";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const PAGE = 50;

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
        <div className="rounded-3xl border bg-surface px-6 py-16 text-center">
          <IndianRupee className="mx-auto size-9 text-ink-faint" aria-hidden />
          <h2 className="mt-3 text-xl font-bold">No payments yet</h2>
          <p className="mt-1 text-ink-soft">Each client&rsquo;s month appears here once the client is added.</p>
        </div>
      </>
    );
  return (
    <>
      <PageHeader
        title={text.pages.payments}
        note={
          <>
            <strong className="font-semibold text-ink tabular-nums">{formatMoney(due)}</strong> due
            {overdue > 0 && overdue === due && <span className="font-semibold text-brand-deep">, all overdue</span>}
            {overdue > 0 && overdue < due && (
              <>
                , of which <strong className="font-semibold text-brand-deep tabular-nums">{formatMoney(overdue)}</strong> is overdue
              </>
            )}
          </>
        }
        action={
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            <Button asChild look="plain" className="max-sm:flex-1">
              <Link href="/import">
                <FileSpreadsheet aria-hidden /> Import sheet
              </Link>
            </Button>
            <Button look="plain" onClick={exportFile} disabled={!shown.length} className="max-sm:flex-1">
              <Download aria-hidden /> Export
            </Button>
          </div>
        }
      />
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div role="group" aria-label="Payment status" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
          {(["all", ...PAY_STATUSES] as const).filter((key) => key === "all" || key === status || withState.some((row) => fits(row, key))).map((key) => (
            <button
              key={key}
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 font-medium text-ink-soft hover:bg-ink/6 aria-pressed:bg-ink aria-pressed:text-white"
            >
              {key === "all" ? "All" : text.payStatus[key]}
              <span className="tabular-nums opacity-85">{key === "all" ? scope.length : withState.filter((row) => fits(row, key)).length}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {select("Client", client, setClient, "All clients", clients)}
          {select("Month", month, setMonth, "All months", months.map((key) => [key, monthName(key)]))}
        </div>
      </div>

      {!shown.length && <p className="rounded-3xl border bg-surface p-8 text-center text-ink-soft">No months match these filters.</p>}
      <ul className="space-y-3 lg:space-y-0 lg:divide-y lg:divide-line lg:rounded-3xl lg:border lg:bg-surface">
        {shown.slice(0, limit).map(({ charge, status: state }) => {
          const parts = payments.filter((payment) => payment.cycleId === charge.cycleId && !payment.voided);
          const open = opened === charge.cycleId;
          return (
            <li
              key={charge.cycleId}
              className="grid grid-cols-2 items-center gap-x-4 gap-y-3 max-lg:rounded-2xl max-lg:border max-lg:bg-surface max-lg:p-4 lg:grid-cols-[minmax(0,1.4fr)_8.5rem_minmax(0,1.5fr)_minmax(0,1fr)_10.5rem] lg:px-5 lg:py-3"
            >
              <Link href={`/clients/${charge.clientId}?tab=payments`} className="col-span-2 flex min-w-0 items-center gap-3 rounded-lg lg:col-span-1">
                <ClientLogo name={charge.clientName} logo={charge.clientLogo} />
                <span className="min-w-0 leading-snug">
                  <span className="block truncate text-[17px] font-semibold">{charge.clientName}</span>
                  <span className="block truncate text-[15px] text-ink-soft">{monthOf(charge)}</span>
                </span>
              </Link>
              <span className="flex flex-wrap gap-1.5 max-lg:col-span-2">
                <PayBadge status={state} />
                {state === "overdue" && isPartPaid(charge) && <PayBadge status="part" />}
              </span>
              <div className="max-lg:col-span-2 lg:pr-4">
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
                {open && (
                  <ul aria-label={`Payments from ${charge.clientName}`} className="mt-2 divide-y divide-line rounded-xl bg-sunken px-3">
                    {parts.map((payment) => (
                      <li key={payment.id} className="py-2 leading-snug">
                        <span className="block font-semibold tabular-nums">{formatMoney(payment.amount)}</span>
                        <span className="text-[15px] text-ink-soft">
                          {text.methods[payment.method]} on {longDay(payment.paidOn)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <span className="leading-snug max-lg:col-span-2">
                <Balance charge={charge} now={now} />
                {charge.dueDate && (state === "due" || state === "part" || state === "overdue") && (
                  <span className={cn("block text-[15px]", state === "overdue" ? "text-brand-deep" : "text-ink-faint")}>
                    {state === "overdue" ? "Was due" : "By"} {longDay(charge.dueDate)}
                  </span>
                )}
              </span>
              <span className="max-lg:col-span-2 lg:text-right">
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
            </li>
          );
        })}
      </ul>
      {shown.length > limit && (
        <div className="mt-4 text-center">
          <Button look="plain" onClick={() => setLimit(limit + PAGE * 2)}>
            Show more ({shown.length - limit} left)
          </Button>
        </div>
      )}
      {pricing && <ChargeDialog charge={pricing} onClose={() => setPricing(undefined)} />}
      {paying && <PaymentDialog charge={paying} now={now} onClose={() => setPaying(undefined)} />}
    </>
  );
}
