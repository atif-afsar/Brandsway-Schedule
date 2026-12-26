import { z } from "zod";
import { amount, date, datesSchema, optional, optionalAmount, packageSchema, PAYMENT_METHODS, type PaymentMethod } from "./clients";

export const PAY_STATUSES = ["overdue", "part", "due", "unset", "paid"] as const;
export type PayStatus = (typeof PAY_STATUSES)[number];

/** One client month and what it costs. Money is in paise. */
export type Charge = {
  cycleId: string;
  clientId: string;
  clientName: string;
  clientLogo: string | null;
  /** False once the client has left. */
  current: boolean;
  start: string;
  end: string;
  price: number | null;
  discount: number;
  dueDate: string | null;
  received: number;
};
export type Payment = {
  id: string;
  cycleId: string;
  amount: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  by: string;
  voided: { by: string; reason: string; at: string } | null;
  /** Sent back when saving, to notice changes made by someone else. */
  seen: string;
};

/** PRD section 5.5, checked in this order. Never stored, so it cannot be out of date. */
export function payState(charge: Pick<Charge, "price" | "discount" | "received" | "dueDate">, today: string): { status: PayStatus; balance: number } {
  if (charge.price === null) return { status: "unset", balance: 0 };
  const balance = charge.price - charge.discount - charge.received;
  if (balance <= 0) return { status: "paid", balance };
  if (charge.dueDate && charge.dueDate < today) return { status: "overdue", balance };
  return { status: charge.received > 0 ? "part" : "due", balance };
}
/** Some money has come in, and some is still to come. Stays true after the due date, when the month is also overdue. */
export const isPartPaid = (charge: Pick<Charge, "price" | "discount" | "received">) =>
  charge.price !== null && charge.received > 0 && charge.received < charge.price - charge.discount;

/** The parts clients usually pay, as a percentage of the price. */
export const PARTS = [20, 30, 50] as const;
/** A percentage of the price, to the nearest rupee. */
export const partOf = (price: number, percent: number) => Math.round((price * percent) / 10_000) * 100;

/** Old months that never got a price are history, not work. Only the newest month of a client who is still here asks for one. */
export function withoutOldUnpriced(charges: Charge[]): Charge[] {
  const newest = new Map<string, string>();
  for (const { clientId, start } of charges) if (start > (newest.get(clientId) ?? "")) newest.set(clientId, start);
  return charges.filter((charge) => charge.price !== null || charge.received > 0 || (charge.current && charge.start === newest.get(charge.clientId)));
}
/** Unpaid money from every month, including old ones. Extra paid in one month is not taken off another. */
export const totalDue = (charges: Charge[], today: string) =>
  charges.reduce((sum, charge) => sum + Math.max(0, payState(charge, today).balance), 0);

const paid = amount.refine((paise) => paise !== 0, "Enter an amount above zero");
const details = { amount: paid, paidOn: date, method: z.enum(PAYMENT_METHODS), reference: optional(120), note: optional(500) };
export const paymentSchema = z.object({ id: z.uuid(), ...details });
export const editPaymentSchema = z.object({ seen: z.string().max(40), ...details });
export const voidSchema = z.object({ reason: z.string().trim().min(1, "Say why, so the history makes sense").max(500, "Keep this under 500 characters") });
export const chargeSchema = z
  .object({
    price: optionalAmount,
    discount: optionalAmount.transform((paise) => paise ?? 0),
    dueDate: date,
    /** Money that came in with the price, such as 50% in advance. */
    advance: z.object({ id: z.uuid(), amount: paid, paidOn: date, method: z.enum(PAYMENT_METHODS) }).optional(),
  })
  .superRefine(({ price, discount, advance }, context) => {
    if (advance && price === null) context.addIssue({ code: "custom", path: ["price"], message: "Enter the price first" });
    if (discount > (price ?? 0)) context.addIssue({ code: "custom", path: ["discount"], message: "The discount can't be more than the price" });
  });
export const renewSchema = datesSchema.and(z.object({ package: packageSchema, price: optionalAmount, dueDate: date }));
export const endSchema = z.object({ decision: z.enum(["pause", "stop"]), confirm: z.boolean().default(false) });
