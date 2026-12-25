import { z } from "zod";
import { date, PAYMENT_METHODS, type PaymentMethod } from "./clients";
import { cycleEnd } from "./cycles";
import { daysBetween } from "./dates";
import type { KnownClient } from "./import";
import { parseMoney } from "./money";
import { matchColumns, plain, readDate, tidy, type Cell, type Grid } from "./sheet";

// A payment tracker: one row per client, with the fee, the due date and what has come in.

const TRACKER_FIELDS = {
  client: { name: "Client", required: true, words: ["client", "clientname", "clients", "name", "brand", "brandname"] },
  fee: { name: "Monthly fee", required: true, words: ["monthlyfee", "fee", "fees", "monthlyfees", "price", "monthlyprice", "package", "billing", "totalamount", "total"] },
  due: { name: "Due date", required: false, words: ["duedate", "due", "paymentdue", "billingdate"] },
  status: { name: "Status", required: false, words: ["status", "paymentstatus"] },
  received: { name: "Received", required: false, words: ["received", "amountreceived", "paid", "amountpaid", "receivedamount"] },
  mode: { name: "Payment mode", required: false, words: ["paymentmode", "mode", "method", "paymentmethod", "paidby"] },
  notes: { name: "Notes", required: false, words: ["notes", "note", "remarks", "remark", "comments"] },
} as const;

export type TrackerRow = { row: number; name: string; fee: number | null; due: string | null; received: number; advance: boolean; method: PaymentMethod; note: string | null; unread: string[] };

const money = (cell: Cell | undefined) => {
  if (!cell) return null;
  if (cell.number !== undefined && !cell.date) return cell.number < 0 ? null : Math.round(cell.number * 100);
  return parseMoney(cell.text.replace(/^(rs\.?|inr)\s*/i, "").replace(/\/-$/, ""));
};
function methodOf(words: string): PaymentMethod {
  const value = plain(words);
  if (/^(upi|gpay|googlepay|phonepe|paytm)/.test(value)) return "upi";
  if (/^(bank|neft|imps|rtgs|transfer)/.test(value)) return "bank";
  if (value.startsWith("cash")) return "cash";
  return /^che(que|ck)/.test(value) ? "cheque" : "other";
}

/** Null when this tab is not a payment tracker. */
export function readTracker(grid: Grid, now: string): TrackerRow[] | null {
  const { header, columns } = matchColumns(grid, TRACKER_FIELDS);
  if (columns.client < 0 || columns.fee < 0 || (columns.received < 0 && columns.status < 0)) return null;
  const year = Number(now.slice(0, 4));
  // "Month | Oct 2026" above the table dates the rows that have no due date of their own.
  const label = grid.rows.slice(0, header).find((row) => plain(row[0]?.text ?? "") === "month")?.[1];
  const month = label && (label.date ?? readDate({ text: `1 ${tidy(label.text)}` }, "dmy", year));
  return grid.rows.slice(header + 1).flatMap((cells, index): TrackerRow[] => {
    const at = (field: keyof typeof TRACKER_FIELDS) => cells[columns[field]] as Cell | undefined;
    const words = (field: keyof typeof TRACKER_FIELDS) => tidy(at(field)?.text ?? "");
    const name = words("client");
    if (!name || /^(grand)?total/.test(plain(name)) || !["fee", "due", "status", "received"].some((field) => words(field as "fee"))) return [];
    const fee = money(at("fee"));
    const received = money(at("received"));
    const status = plain(words("status"));
    const due = at("due") ? readDate(at("due")!, "dmy", year) : null;
    return [{
      row: header + 2 + index,
      name,
      fee,
      due: due ?? month ?? null,
      // "Paid" with no amount means the whole fee.
      received: received || (status === "paid" ? (fee ?? 0) : 0),
      advance: status === "advance",
      method: methodOf(words("mode")),
      note: words("notes") || null,
      unread: [
        words("fee") && fee === null && "fee",
        words("due") && !due && "due date",
        words("received") && received === null && "received amount",
      ].filter((item): item is string => Boolean(item)),
    }];
  });
}

/** The same client under a longer or shorter name, such as "Lantern" and "Lantern Tea". Only when there is one answer. */
export function likelyClient<T extends { name: string }>(name: string, clients: T[]): T | null {
  const same = clients.find((client) => plain(client.name) === plain(name));
  if (same) return same;
  const words = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const mine = words(name);
  const close = clients.filter((client) => {
    const theirs = words(client.name);
    const short = Math.min(mine.length, theirs.length);
    return short > 0 && mine.slice(0, short).join().length > 2 && mine.slice(0, short).join() === theirs.slice(0, short).join();
  });
  return close.length === 1 ? close[0] : null;
}

export type TrackerPlan = {
  source: TrackerRow;
  client: KnownClient | null;
  month: { start: string; end: string } | null;
  price: number | null;
  /** Already recorded in the app for this month. */
  before: number;
  /** Still to record now. */
  add: number;
  paidOn: string;
  /** Newer months without a price. */
  later: number;
  problem?: string;
};
type Months = KnownClient["months"];

/** The month a due date belongs to: one that starts close to it, or else the one it falls in. */
function monthFor(months: Months, due: string) {
  const gap = (month: Months[number]) => Math.abs(daysBetween(due, month.start));
  const near = months.filter((month) => gap(month) <= 10).sort((a, b) => gap(a) - gap(b))[0];
  return near ?? months.find((month) => due >= month.start && due < month.end) ?? null;
}

/** picks: the client chosen by hand for a row, or "new". */
export function planTracker(rows: TrackerRow[], known: KnownClient[], picks: Record<number, string>, today: string): TrackerPlan[] {
  const taken = new Set<string>();
  return rows.map((source): TrackerPlan => {
    const pick = picks[source.row];
    const client = pick === "new" ? null : pick ? (known.find((item) => item.id === pick) ?? null) : likelyClient(source.name, known);
    const plan: TrackerPlan = { source, client, month: null, price: source.fee, before: 0, add: 0, paidOn: today, later: 0 };
    const key = client?.id ?? plain(source.name);
    if (taken.has(key)) return { ...plan, problem: "Another row is already for this client." };
    taken.add(key);
    if (!client && known.some((item) => plain(item.name) === plain(source.name))) return { ...plan, problem: "This client is already in the app." };
    if (source.unread.length) return { ...plan, problem: `The ${source.unread.join(" and ")} can't be read. Correct it in the sheet.` };
    if (!source.due) return { ...plan, problem: "The due date is missing in the sheet." };
    if (source.fee === null && !source.received) return { ...plan, problem: "No fee yet, so there is nothing to save." };

    const months = client?.months ?? [];
    const found = monthFor(months, source.due);
    if (found?.status === "draft" && !found.charged) return { ...plan, problem: "This month isn't renewed in the app yet." };
    if (found) plan.month = { start: found.start, end: found.end };
    else {
      const next = months.find((month) => month.start > source.due!)?.start;
      const usual = cycleEnd(source.due);
      const end = next && next < usual ? next : usual;
      if (source.due > today) return { ...plan, problem: "This month hasn't started yet." };
      if (client && end > today) return { ...plan, problem: "This month isn't in the app. Renew the client first." };
      plan.month = { start: source.due, end };
    }
    plan.price = found?.price ?? source.fee;
    plan.before = found?.payments.reduce((sum, payment) => sum + payment.amount, 0) ?? 0;
    plan.add = Math.max(0, source.received - plan.before);
    // The sheet has no payment date, so the due date is used. Money that came later is dated today.
    plan.paidOn = plan.before || source.due > today ? today : source.due;
    plan.later = source.fee === null ? 0 : months.filter((month) => month.charged && month.price === null && month.start > plan.month!.start).length;
    return plan;
  });
}

const paise = z.number().int().min(0).max(1e13);
export const trackerSchema = z.object({
  later: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.uuid().nullable(),
        name: z.string().trim().min(1).max(160),
        start: date,
        end: date,
        price: paise.nullable(),
        before: paise,
        payment: z.object({ id: z.uuid(), amount: paise.min(1), paidOn: date, kind: z.enum(["advance", "regular"]), method: z.enum(PAYMENT_METHODS), note: z.string().max(500) }).nullable(),
      }),
    )
    .min(1)
    .max(300),
});
export type TrackerRequest = z.input<typeof trackerSchema>;

export const trackerRequest = (plans: TrackerPlan[], later: boolean, idFor: (row: number) => string): TrackerRequest => ({
  later,
  rows: plans
    .filter((plan) => !plan.problem && plan.month)
    .map(({ source, client, month, before, add, paidOn }) => ({
      id: client?.id ?? null,
      name: client?.name ?? source.name,
      ...month!,
      price: source.fee,
      before,
      payment: add
        ? { id: idFor(source.row), amount: add, paidOn, kind: source.advance ? "advance" : "regular", method: source.method, note: ["From the payment sheet", source.note].filter(Boolean).join(": ").slice(0, 500) }
        : null,
    })),
});
/** The same request in database field names. */
export const trackerRows = ({ rows }: TrackerRequest) =>
  rows.map(({ start, end, price, before, payment, ...row }) => ({
    ...row,
    start_date: start,
    end_date: end,
    price_paise: price,
    received_before: before,
    payment: payment && { id: payment.id, amount_paise: payment.amount, paid_on: payment.paidOn, kind: payment.kind, method: payment.method, note: payment.note },
  }));
