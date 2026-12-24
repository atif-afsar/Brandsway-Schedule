import type { ClientStatus, CycleView } from "./clients";
import { daysBetween } from "./dates";

export type RenewalState = "early" | "soon" | "undecided" | "renewed" | "pausing" | "stopping" | "paused" | "inactive";
type Month = Pick<CycleView, "start" | "end" | "status" | "decision">;

/** Where a client stands at month end (PRD section 6.4). Cycles run from newest to oldest. */
export function renewalOf<M extends Month>(status: ClientStatus, cycles: M[], now: string): { state: RenewalState; last: M; next?: M } | null {
  const last = cycles.find((cycle) => cycle.status !== "draft");
  const next = cycles.find((cycle) => cycle.status === "draft");
  if (!last) return null;
  const state = ((): RenewalState => {
    if (status !== "active") return status;
    if (last.decision === "renew") return "renewed";
    if (last.decision === "pause") return "pausing";
    if (last.decision === "stop") return "stopping";
    if (last.end <= now) return "undecided";
    return daysBetween(now, last.end) <= 7 ? "soon" : "early";
  })();
  return { state, last, next };
}
