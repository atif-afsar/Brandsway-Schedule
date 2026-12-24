import { z } from "zod";
import { date, packageSchema, PAYMENT_METHODS, type PaymentMethod } from "./clients";
import { POST_TYPES, spreadSlots, type Package } from "./cycles";
import { parseMoney } from "./money";
import { sameName, type PaymentRow } from "./sheet";

const month = z.object({ start: date, end: date });
const words = (max: number) => z.string().trim().max(max).nullable();
export const contentImportSchema = z.object({
  months: z.array(month).max(60),
  rows: z
    .array(
      z.object({
        type: z.enum(POST_TYPES),
        date,
        topic: words(200),
        caption: words(5000),
        assigneeId: z.uuid().nullable(),
        status: z.enum(["idea", "posted", "cancelled"]),
        liveUrl: z.url({ protocol: /^https$/ }).max(1100).nullable(),
        repeat: z.boolean(),
      }),
    )
    .min(1)
    .max(2000),
});
export type ContentImport = z.input<typeof contentImportSchema>;

const paise = z.number().int().min(0).max(1e13);
export const paymentImportSchema = z.object({
  clients: z
    .array(
      z.object({
        id: z.uuid().nullable(),
        name: z.string().trim().min(1).max(160),
        package: packageSchema.nullable(),
        months: z
          .array(
            month.extend({
              price: paise.nullable(),
              payments: z.array(z.object({ id: z.uuid(), amount: paise.min(1), paidOn: date, kind: z.enum(["advance", "regular"]), method: z.enum(PAYMENT_METHODS) })).max(2),
            }),
          )
          .min(1)
          .max(60),
      }),
    )
    .min(1)
    .max(300),
});
export type PaymentImport = z.input<typeof paymentImportSchema>;

/** What the app already knows, for matching the payment sheet. */
export type KnownClient = {
  id: string;
  name: string;
  months: { id: string; start: string; end: string; status: "draft" | "active" | "completed"; charged: boolean; price: number | null; payments: { amount: number; paidOn: string }[] }[];
};

/** What the person typed or changed in the preview. Empty means "as in the sheet". */
export type PaymentEdits = {
  clients: Record<string, { id?: string | "new"; price?: string; package?: Package }>;
  rows: Record<number, { skip?: boolean; received?: string; receivedOn?: string; advance?: string; advanceOn?: string }>;
};
export type PlannedPayment = { kind: "advance" | "regular"; amount: number | null; paidOn: string | null; share: number | null; repeat: boolean; problem?: string };
export type PlannedRow = { source: PaymentRow; skip: boolean; month: { start: string; end: string } | null; known: KnownClient["months"][number] | null; price: number | null; payments: PlannedPayment[]; problems: string[] };
export type PlannedClient = { key: string; name: string; match: KnownClient | null; price: number | null; priceText: string; package: Package; rows: PlannedRow[]; problem?: string };

/** Works out exactly what an import would save, and everything still stopping it. */
export function planPayments(rows: PaymentRow[], known: KnownClient[], edits: PaymentEdits, today: string): PlannedClient[] {
  const groups = new Map<string, PaymentRow[]>();
  for (const row of rows) {
    const key = [...groups.keys()].find((name) => sameName(name, row.client)) ?? row.client;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, group]) => {
    const edit = edits.clients[key] ?? {};
    const match = edit.id === "new" ? null : (known.find((client) => (edit.id ? client.id === edit.id : sameName(client.name, key))) ?? null);
    const priceText = edit.price ?? "";
    const price = parseMoney(priceText);
    const planned = group.map((source): PlannedRow => {
      const change = edits.rows[source.row] ?? {};
      const month = source.start && source.end ? { start: source.start, end: source.end } : null;
      const existing = (month && match?.months.find((item) => month.start >= item.start && month.start < item.end)) || null;
      const cost = existing?.price ?? price;
      const problems: string[] = [];
      if (!month) problems.push("The starting date can't be read.");
      else if (month.end <= month.start) problems.push("The end date is before the start.");
      else if (!existing && match) {
        const last = match.months.filter((item) => item.status !== "draft").at(-1);
        if (month.end > today || (last && month.start >= last.start)) problems.push("This month isn't in the app. Renew the client there first.");
        else if (match.months.some((item) => month.start < item.end && item.start < month.end)) problems.push("These dates overlap a month already in the app.");
      }
      if (existing?.status === "draft" && !existing.charged) problems.push("This month isn't renewed in the app yet.");

      const payments: PlannedPayment[] = [];
      const add = (kind: PlannedPayment["kind"], amount: number | null, paidOn: string | null, share: number | null, missing: string) => {
        const repeat = Boolean(existing?.payments.some((payment) => payment.amount === amount && payment.paidOn === paidOn));
        const problem = amount === null ? missing : amount === 0 ? "Enter an amount above zero." : !paidOn ? "Enter the date." : paidOn > today ? "The date is in the future." : undefined;
        payments.push({ kind, amount, paidOn, share, repeat, problem: repeat ? undefined : problem });
      };
      if (source.advance || change.advance) {
        const share = source.advance && "share" in source.advance && change.advance === undefined ? source.advance.share : null;
        const amount = change.advance !== undefined ? parseMoney(change.advance) : share !== null ? (cost === null ? null : Math.round(cost * share)) : (source.advance as { paise: number }).paise;
        if (change.advance !== "") add("advance", amount, (change.advanceOn ?? source.advanceDate ?? source.start)?.trim() || null, share, share !== null ? "Enter the price first, because the advance is a percentage." : "Enter an amount, like 20,000.");
      }
      if (source.received || change.receivedOn) {
        const text = change.received ?? "";
        if (change.receivedOn !== "") add("regular", parseMoney(text), (change.receivedOn ?? source.received)?.trim() || null, null, "Enter the amount received.");
      }
      return { source, skip: Boolean(change.skip), month, known: existing, price: cost, payments, problems };
    });
    const kept = planned.filter((row) => !row.skip);
    let problem: string | undefined;
    if (!key) problem = "These rows have no client name. Leave them out, or add the name in the sheet.";
    else if (priceText && price === null) problem = "Enter the price as an amount, like 20,000.";
    else if (!match) {
      if (kept.filter((row) => row.month && row.month.end > today).length > 1) problem = "Two of these months haven't ended yet. Leave one out.";
      const sorted = kept.flatMap((row) => row.month ?? []).sort((a, b) => a.start.localeCompare(b.start));
      if (sorted.some((item, index) => index > 0 && item.start < sorted[index - 1].end)) problem = "Some of these months overlap. Leave one out, or correct the sheet.";
    }
    return { key, name: match?.name ?? key, match, price, priceText, package: edit.package ?? {}, rows: planned, problem };
  });
}

export const planProblems = (plan: PlannedClient[]) =>
  plan.reduce((sum, client) => {
    const kept = client.rows.filter((row) => !row.skip);
    return sum + (kept.length && client.problem ? 1 : 0) + kept.reduce((count, row) => count + row.problems.length + row.payments.filter((payment) => payment.problem).length, 0);
  }, 0);

/** The request for the server. Ids stay the same when the button is pressed twice. */
export function paymentRequest(plan: PlannedClient[], method: PaymentMethod, idFor: (row: number, kind: string) => string): PaymentImport {
  return {
    clients: plan
      .map((client) => ({
        id: client.match?.id ?? null,
        name: client.name,
        package: client.match || !Object.values(client.package).some(Boolean) ? null : client.package,
        months: client.rows
          .filter((row) => !row.skip && row.month)
          .map((row) => ({
            ...(row.known ? { start: row.known.start, end: row.known.end } : row.month!),
            price: client.price,
            payments: row.payments
              .filter((payment) => !payment.repeat)
              .map((payment) => ({ id: idFor(row.source.row, payment.kind), amount: payment.amount!, paidOn: payment.paidOn!, kind: payment.kind, method })),
          })),
      }))
      .filter((client) => client.months.length),
  };
}

/** The same request in database field names. A new client's running month gets its empty slots, as when added by hand. */
export const paymentRows = ({ clients }: PaymentImport | z.output<typeof paymentImportSchema>, today: string) =>
  clients.map((client) => {
    const open = client.months.find((item) => item.end > today);
    return {
      id: client.id,
      name: client.name,
      package: client.package ?? {},
      slots: client.package && open ? spreadSlots(client.package, open.start, open.end, today) : [],
      months: client.months.map((item) => ({
        start_date: item.start,
        end_date: item.end,
        price_paise: item.price,
        payments: item.payments.map((payment) => ({ id: payment.id, amount_paise: payment.amount, paid_on: payment.paidOn, kind: payment.kind, method: payment.method })),
      })),
    };
  });
