import { cycleEnd, spreadSlots, type Package } from "@/lib/cycles";
import { today } from "@/lib/dates";
import type { Db } from "./db";

/** Closes and starts months, sends date alerts, and prepares the next one seven days ahead. Safe to run any number of times. */
export async function runDaily(db: Db): Promise<number> {
  const due = await db<{ client_id: string; start_date: string; billing_day: number; package: Package }>("select client_id, start_date::text, billing_day, package from app.daily_roll()");
  for (const client of due) {
    const end = cycleEnd(client.start_date, client.billing_day);
    const slots = spreadSlots(client.package, client.start_date, end, today());
    await db("select app.daily_draft($1, $2, $3)", [client.client_id, end, JSON.stringify(slots)]);
  }
  await db("select app.daily_alerts()");
  return due.length;
}
