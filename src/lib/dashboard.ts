import type { ClientStatus, CycleView } from "./clients";
import { daysBetween } from "./dates";
import { payState, type Charge, type PayStatus } from "./payments";
import { renewalOf, type RenewalState } from "./renewal";

export type Overview = {
  id: string;
  name: string;
  logo: string | null;
  status: ClientStatus;
  /** The current month, or the last one when there is no current month. */
  cycle: (Pick<CycleView, "start" | "end" | "status" | "decision"> & { total: number; posted: number }) | null;
  renewal: RenewalState | null;
  late: number;
  risk: number;
  waiting: number;
  /** Unpaid money from every month. */
  due: number;
  overdue: number;
  pay: PayStatus | null;
  /** Months without a price. */
  unpriced: number;
  /** The latest work on this client's posts. */
  touched: { at: string; by: string } | null;
};

/** PRD section 7.1, most important first. */
export const REASONS = ["undecided", "overdue", "late", "soon", "risk", "unpriced", "quiet"] as const;
export type Reason = (typeof REASONS)[number];
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;

export function reasonsFor(client: Overview, at = Date.now()): Reason[] {
  const checks: Record<Reason, boolean> = {
    undecided: client.renewal === "undecided",
    overdue: client.overdue > 0,
    late: client.late > 0,
    soon: client.renewal === "soon",
    risk: client.risk > 0,
    unpriced: client.unpriced > 0,
    quiet: client.late + client.risk > 0 && (!client.touched || at - Date.parse(client.touched.at) > THREE_DAYS),
  };
  return REASONS.filter((reason) => checks[reason]);
}

/** One payment status for all of a client's months: the most urgent one. */
export function moneyOf(charges: Charge[], today: string): Pick<Overview, "due" | "overdue" | "pay" | "unpriced"> {
  const states = charges.map((charge) => payState(charge, today));
  const sum = (only?: PayStatus) => states.filter((s) => !only || s.status === only).reduce((total, s) => total + Math.max(0, s.balance), 0);
  const pay = (["overdue", "part", "due", "unset", "paid"] as const).find((status) => states.some((s) => s.status === status)) ?? null;
  return { due: sum(), overdue: sum("overdue"), pay, unpriced: states.filter((s) => s.status === "unset").length };
}

export const renewalState = (status: ClientStatus, cycle: Overview["cycle"], today: string) => (cycle ? renewalOf(status, [cycle], today)!.state : null);

export const FOCUS = ["active", "late", "waiting", "soon", "due"] as const;
export type Focus = (typeof FOCUS)[number];
export const inFocus: Record<Focus, (client: Overview, today: string) => boolean> = {
  active: (client) => client.status === "active",
  late: (client) => client.late > 0,
  waiting: (client) => client.waiting > 0,
  soon: (client, today) => client.cycle?.status === "active" && client.status === "active" && daysBetween(today, client.cycle.end) <= 7,
  due: (client) => client.due > 0,
};
