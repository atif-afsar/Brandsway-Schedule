"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { announceChange } from "@/components/app/live";
import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/clients";
import { POST_TYPES } from "@/lib/cycles";
import { addDays, longDay } from "@/lib/dates";
import { paymentRequest, planPayments, planProblems, type KnownClient, type PaymentEdits, type PlannedClient, type PlannedPayment, type PlannedRow } from "@/lib/import";
import { formatMoney } from "@/lib/money";
import { guessOrder, lacksYear, PAYMENT_FIELDS, readDate, readPayments, type Columns, type Grid, type PaymentField } from "@/lib/sheet";
import { text } from "@/lib/text";
import { ConfirmBar, DateQuestions, Finished, Notice } from "./parts";

type Props = { grid: Grid; header: number; columns: Columns<PaymentField>; known: KnownClient[]; now: string };
const DATES = ["start", "end", "received", "advanceDate"] as const;
const rupees = (paise: number) => String(paise / 100);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function PaymentImport({ grid, header, columns, known, now }: Props) {
  const cells = useMemo(() => grid.rows.slice(header + 1).flatMap((row) => DATES.map((field) => row[columns[field]] ?? { text: "" })), [grid, header, columns]);
  const guess = useMemo(() => guessOrder(cells), [cells]);
  const [order, setOrder] = useState(guess?.order ?? "dmy");
  const [settled, setSettled] = useState(!guess || guess.certain);
  const [year, setYear] = useState(Number(now.slice(0, 4)));
  const [edits, setEdits] = useState<PaymentEdits>({ clients: {}, rows: {} });
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<{ months: number; added: number }>();
  const ids = useRef(new Map<string, string>());

  const { rows, ignored } = useMemo(() => readPayments(grid, header, columns, order, year), [grid, header, columns, order, year]);
  const plan = planPayments(rows, known, edits, now);
  const kept = plan.flatMap((client) => client.rows).filter((row) => !row.skip);
  const editClient = (key: string, change: PaymentEdits["clients"][string]) => setEdits((all) => ({ ...all, clients: { ...all.clients, [key]: { ...all.clients[key], ...change } } }));
  const editRow = (row: number, change: PaymentEdits["rows"][number]) => setEdits((all) => ({ ...all, rows: { ...all.rows, [row]: { ...all.rows[row], ...change } } }));

  async function confirm() {
    setBusy(true);
    setProblem(undefined);
    const idFor = (row: number, kind: string) => {
      const key = `${row}:${kind}`;
      if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID());
      return ids.current.get(key)!;
    };
    try {
      const { count: months } = await api<{ count: number }>("POST", "/api/import/payments", paymentRequest(plan, method, idFor));
      setDone({ months, added: plan.filter((client) => !client.match && client.rows.some((row) => !row.skip)).length });
      announceChange();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  if (done)
    return (
      <Finished title={`${count(done.months, "month")} imported`} note={done.added ? `${count(done.added, "new client")} added.` : undefined}>
        <Button asChild>
          <Link href="/payments">See payments</Link>
        </Button>
        <Button asChild look="plain">
          <Link href="/clients">See clients</Link>
        </Button>
      </Finished>
    );
  return (
    <div className="space-y-4">
      <DateQuestions
        sample={guess && !guess.certain ? { text: guess.sample.text, dmy: say(readDate(guess.sample, "dmy", year)), mdy: say(readDate(guess.sample, "mdy", year)) } : undefined}
        order={order}
        settled={settled}
        onOrder={(next) => (setOrder(next), setSettled(true))}
        years={cells.some(lacksYear) ? [-1, 0, 1].map((step) => Number(now.slice(0, 4)) + step) : undefined}
        year={year}
        onYear={setYear}
      />
      <div className="rounded-3xl border bg-surface p-4 sm:p-5">
        <SelectField label="How were these payments made?" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)} className="max-w-xs">
          {PAYMENT_METHODS.map((key) => (
            <option key={key} value={key}>
              {text.methods[key]}
            </option>
          ))}
        </SelectField>
        <p className="mt-1.5 text-sm text-ink-faint">Used for all of them. The owner can correct single payments later.</p>
      </div>
      {ignored.length > 0 && <Notice>Headings skipped: {ignored.join(", ")}.</Notice>}
      {!plan.length && <p className="rounded-3xl border bg-surface p-8 text-center text-ink-soft">No clients were found under these headings.</p>}
      {plan.map((client) => (
        <ClientCard key={client.key} client={client} known={known} now={now} onClient={(change) => editClient(client.key, change)} onRow={editRow} />
      ))}
      {plan.length > 0 && (
        <ConfirmBar left={planProblems(plan) + (settled ? 0 : 1)} label={`Import ${count(kept.length, "month")}`} busy={busy} problem={problem} disabled={!kept.length} onConfirm={confirm} />
      )}
    </div>
  );
}

function ClientCard({ client, known, now, onClient, onRow }: {
  client: PlannedClient;
  known: KnownClient[];
  now: string;
  onClient: (change: PaymentEdits["clients"][string]) => void;
  onRow: (row: number, change: PaymentEdits["rows"][number]) => void;
}) {
  const kept = client.rows.filter((row) => !row.skip);
  // A month that already has a price keeps it, so the price is asked for only when it would be used.
  const asksPrice = kept.some((row) => row.known?.price == null);
  return (
    <section aria-label={client.key || "Rows without a client"} className="rounded-3xl border bg-surface">
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        <div className="sm:col-span-2">
          <h2 className="text-xl font-bold break-words">{client.key || "No client name"}</h2>
        </div>
        {client.key && (
          <SelectField label="Client in the app" value={client.match?.id ?? "new"} onChange={(event) => onClient({ id: event.target.value })}>
            <option value="new">Add as a new client</option>
            {known.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectField>
        )}
        {client.key && asksPrice && (
          <Field
            label="Price a month"
            inputMode="decimal"
            placeholder="20,000"
            value={client.priceText}
            onChange={(event) => onClient({ price: event.target.value })}
            hint={client.price === null ? "Left empty, it shows as “Price not set”." : undefined}
          />
        )}
        {client.key && !client.match && (
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-[15px] font-semibold">
              Posts a month <span className="font-normal text-ink-faint">(you can also set this later)</span>
            </legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {POST_TYPES.map((type) => (
                <Field
                  key={type}
                  label={text.postTypes[type].many}
                  type="number"
                  min={0}
                  max={200}
                  inputMode="numeric"
                  placeholder="0"
                  value={client.package[type] ?? ""}
                  onChange={(event) => onClient({ package: { ...client.package, [type]: Math.min(200, Math.max(0, Math.floor(Number(event.target.value)))) || undefined } })}
                />
              ))}
            </div>
          </fieldset>
        )}
        {client.problem && kept.length > 0 && <Problem>{client.problem}</Problem>}
      </div>
      <ul>
        {client.rows.map((row) => (
          <MonthRow key={row.source.row} row={row} now={now} onRow={(change) => onRow(row.source.row, change)} />
        ))}
      </ul>
    </section>
  );
}

const Problem = ({ children }: { children: string }) => <p className="font-medium text-brand-deep sm:col-span-2">{children}</p>;

function MonthRow({ row, now, onRow }: { row: PlannedRow; now: string; onRow: (change: PaymentEdits["rows"][number]) => void }) {
  const month = row.known ?? row.month;
  const paid = row.payments.reduce((sum, payment) => sum + (payment.kind === "advance" ? (payment.amount ?? 0) : 0), 0);
  const balance = row.price === null ? null : row.price - paid;
  return (
    <li className="border-t p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-semibold">{month ? `${longDay(month.start)} to ${longDay(addDays(month.end, -1))}` : `Row ${row.source.row}`}</p>
          <p className="text-[15px] text-ink-soft">
            Row {row.source.row}
            {row.known ? ", already in the app" : month && (month.end > now ? ", running now" : ", past month")}
            {row.known?.price != null && `, price ${formatMoney(row.known.price)}`}
          </p>
        </div>
        <Button look="plain" onClick={() => onRow({ skip: !row.skip })}>
          {row.skip ? "Include" : "Leave out"}
          <span className="sr-only"> row {row.source.row}</span>
        </Button>
      </div>
      {!row.skip && (
        <>
          {row.problems.map((problem) => (
            <Problem key={problem}>{problem}</Problem>
          ))}
          {row.source.unread.length > 0 && (
            <p className="mt-1 text-[15px] text-amber">Not understood in the sheet: {row.source.unread.map((field) => PAYMENT_FIELDS[field].name.toLowerCase()).join(", ")}. Add it below if you need it.</p>
          )}
          <div className="mt-3 space-y-3">
            {row.payments.map((payment) => (
              <PaymentLine key={payment.kind} row={row} payment={payment} balance={balance} onRow={onRow} />
            ))}
            <div className="flex flex-wrap gap-x-2">
              {!row.payments.some((payment) => payment.kind === "advance") && (
                <Button look="quiet" className="-ml-3 px-3" onClick={() => onRow({ advance: " ", advanceOn: row.month?.start })}>
                  Add an advance
                </Button>
              )}
              {!row.payments.some((payment) => payment.kind === "regular") && (
                <Button look="quiet" className="-ml-3 px-3" onClick={() => onRow({ receivedOn: row.month && row.month.start < now ? row.month.start : now })}>
                  Add a payment
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </li>
  );
}

function PaymentLine({ row, payment, balance, onRow }: { row: PlannedRow; payment: PlannedPayment; balance: number | null; onRow: (change: PaymentEdits["rows"][number]) => void }) {
  const advance = payment.kind === "advance";
  const label = advance ? "Advance" : "Payment";
  const [typed, setTyped] = useState<string>();
  const shown = typed ?? (payment.amount === null ? "" : rupees(payment.amount));
  const change = (value: string) => (setTyped(value), onRow(advance ? { advance: value || " " } : { received: value }));
  if (payment.repeat)
    return (
      <p className="rounded-2xl bg-sunken px-4 py-3">
        {label} of {formatMoney(payment.amount!)} on {longDay(payment.paidOn!)} is already recorded.
      </p>
    );
  return (
    <div role="group" aria-label={`${label}, row ${row.source.row}`} className="grid gap-3 rounded-2xl bg-sunken p-3.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field
        label={advance ? (payment.share ? `Advance (${Math.round(payment.share * 100)}% of the price)` : "Advance received") : "Amount received"}
        inputMode="decimal"
        placeholder="20,000"
        value={shown}
        onChange={(event) => change(event.target.value)}
      />
      <Field label="Received on" type="date" value={payment.paidOn ?? ""} onChange={(event) => onRow(advance ? { advanceOn: event.target.value } : { receivedOn: event.target.value || " " })} />
      <Button look="quiet" className="min-h-12" onClick={() => onRow(advance ? { advance: "" } : { receivedOn: "" })}>
        Remove
        <span className="sr-only"> {label.toLowerCase()}</span>
      </Button>
      {!advance && payment.amount === null && balance !== null && balance > 0 && (
        <Button look="plain" className="sm:col-span-3 sm:justify-self-start" onClick={() => change(rupees(balance))}>
          Use the full balance, {formatMoney(balance)}
        </Button>
      )}
      {payment.problem && <p className="font-medium text-brand-deep sm:col-span-3">{payment.problem}</p>}
    </div>
  );
}
const say = (date: string | null) => date && longDay(date);
