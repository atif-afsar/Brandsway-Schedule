import { today } from "@/lib/dates";
import { runDaily } from "./daily";
import { asVisitor } from "./db";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const store = globalThis as unknown as { brandswayDaily?: { done: string } };

/** Runs the daily job when the server starts and at 00:15 in India. A failed run is tried again. */
export function startSchedule() {
  if (store.brandswayDaily) return;
  const state = (store.brandswayDaily = { done: "" });
  const check = async () => {
    const day = today();
    if (state.done === day || (state.done && clock.format(new Date()) < "00:15")) return;
    try {
      const made = await asVisitor(runDaily);
      state.done = day;
      console.log(`Daily job done for ${day}. New months prepared: ${made}`);
    } catch (error) {
      console.error("Daily job failed. It will run again in five minutes.", error);
    }
  };
  void check();
  setInterval(check, 5 * 60_000).unref();
}
