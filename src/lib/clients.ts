import { z } from "zod";
import { packageTotal, POST_TYPES, type Package, type Slot } from "./cycles";
import { addDays, daysBetween, isDate } from "./dates";
import { parseMoney } from "./money";

export const PLATFORMS = ["instagram", "facebook", "youtube", "linkedin", "x", "threads", "pinterest", "google"] as const;
export type Platform = (typeof PLATFORMS)[number];
export type ClientStatus = "active" | "paused" | "inactive";
export const PAYMENT_METHODS = ["upi", "bank", "cash", "cheque", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters`)
    .nullish()
    .transform((value) => value || null);

const isWebAddress = (value: string) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter the client's name").max(160, "Keep this under 160 characters"),
  contactName: optional(120),
  contactPhone: optional(20).refine((value) => !value || /^\+?[\d\s()-]{8,20}$/.test(value), "Enter a valid phone number"),
  whatsappGroupName: optional(120),
  platforms: z.array(z.enum(PLATFORMS)).default([]).transform((all) => PLATFORMS.filter((p) => all.includes(p))),
  brandColors: z
    .array(z.string().regex(/^#[0-9a-f]{6}$/i, "Use a colour like #D7132A"))
    .max(6, "Add up to 6 colours")
    .default([]),
  driveFolderUrl: optional(500).refine((value) => !value || isWebAddress(value), "Paste the full link, starting with https://"),
});
export type Profile = z.output<typeof profileSchema>;

export const packageSchema = z
  .partialRecord(z.enum(POST_TYPES), z.number().int().min(0).max(200, "Use 200 or fewer"))
  .transform((pack) => Object.fromEntries(Object.entries(pack).filter(([, count]) => count)) as Package)
  .refine((pack) => packageTotal(pack) > 0, "Add at least one post");

export const date = z.string().refine(isDate, "Choose a date");
export const optionalAmount = z.string().trim().transform((value, context) => {
  const paise = parseMoney(value);
  if (value && paise === null) context.addIssue({ code: "custom", message: "Enter an amount, like 20,000" });
  return paise;
});
export const amount = optionalAmount.refine((paise) => paise !== null, "Enter an amount, like 20,000");

export const datesSchema = z.object({ startDate: date, endDate: date }).superRefine((value, context) => {
  const days = daysBetween(value.startDate, value.endDate);
  if (days < 1) context.addIssue({ code: "custom", path: ["endDate"], message: "The end must be after the start" });
  if (days > 92) context.addIssue({ code: "custom", path: ["endDate"], message: "Keep one month's cycle under 3 months" });
});

export const billingSchema = z
  .object({
    price: optionalAmount,
    dueDate: date,
    advance: optionalAmount,
    advanceDate: date,
    advanceMethod: z.enum(PAYMENT_METHODS),
  })
  .superRefine((value, context) => {
    if (value.advance === 0) context.addIssue({ code: "custom", path: ["advance"], message: "Enter an amount, or leave this empty" });
    if (value.advance && value.price === null) context.addIssue({ code: "custom", path: ["price"], message: "Enter the price first" });
  });

export const newClientSchema = z
  .object({ profile: profileSchema, package: packageSchema, dates: datesSchema, billing: billingSchema.nullable() })
  .superRefine(({ dates, billing }, context) => {
    if (billing && (billing.dueDate < dates.startDate || billing.dueDate > addDays(dates.startDate, 365)))
      context.addIssue({ code: "custom", path: ["dueDate"], message: "Choose a date on or after the start" });
  });
export const editProfileSchema = profileSchema.extend({ seen: z.string().max(40) });
export const priceSchema = z.object({ price: amount, dueDate: date });

export type ClientRow = {
  id: string;
  name: string;
  logo: string | null;
  status: ClientStatus;
  /** The current month, or the last one when there is no current month. */
  cycle: { start: string; end: string; status: CycleView["status"]; decision: CycleView["decision"]; total: number; posted: number } | null;
  /** Unpaid money from every month. Undefined when this person may not see money. */
  due?: number;
  /** Undefined when this person may not see money. Null when no price is set. */
  price?: number | null;
};

export type CycleView = {
  id: string;
  start: string;
  end: string;
  status: "draft" | "active" | "completed";
  /** What happens after this month. */
  decision: "pending" | "renew" | "pause" | "stop";
  package: Package;
  counts: { type: (typeof POST_TYPES)[number]; status: string; posts: number }[];
};

export type ActivityEntry = {
  id: string;
  who: string;
  action: string;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
  at: string;
};

export type ClientView = Profile & {
  id: string;
  logo: string | null;
  status: ClientStatus;
  billingDay: number;
  /** Sent back when saving, to notice changes made by someone else. */
  seen: string;
  package: Package;
  cycles: CycleView[];
  billing?: { price: number | null; dueDate: string | null } | null;
  /** The usual price and days to pay, used when renewing. */
  terms?: { price: number | null; dueDays: number };
};
export type { Slot };
