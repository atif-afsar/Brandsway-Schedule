import { addDays, daysBetween, weekday } from "./dates";

export const POST_TYPES = ["post", "reel", "carousel", "story", "other"] as const;
export type PostType = (typeof POST_TYPES)[number];
export type Package = Partial<Record<PostType, number>>;
export type Slot = { type: PostType; date: string };

export const packageTotal = (pack: Package) => POST_TYPES.reduce((sum, type) => sum + (pack[type] ?? 0), 0);

/**
 * The renewal date, one month on. It keeps the client's own billing day, so
 * a day-30 client goes 30 Jan, 28 Feb, 30 Mar.
 */
export function cycleEnd(start: string, billingDay = Number(start.slice(8))): string {
  const [year, month, day] = start.split("-").map(Number);
  const inMonth = (offset: number, wanted: number) => Math.min(wanted, new Date(Date.UTC(year, month + offset, 0)).getUTCDate());
  // A month that starts on another day than usual runs a full month from there. It must never come out longer.
  const wanted = day === inMonth(0, billingDay) ? billingDay : day;
  return new Date(Date.UTC(year, month, inMonth(1, wanted))).toISOString().slice(0, 10);
}

/** Spreads a package evenly over a cycle, mixing the types and leaving Sundays free. */
export function spreadSlots(pack: Package, start: string, end: string, now?: string): Slot[] {
  // When the cycle has already begun, start from today so no slot is born late.
  const from = now && now > start && now < end ? now : start;
  const all = Array.from({ length: daysBetween(from, end) }, (_, index) => addDays(from, index));
  const weekdays = all.filter((date) => weekday(date) !== 0);
  const days = weekdays.length ? weekdays : all;

  const queue = POST_TYPES.flatMap((type) => {
    const count = pack[type] ?? 0;
    return Array.from({ length: count }, (_, index) => ({ type, count, place: (index + 0.5) / count }));
  }).sort((a, b) => a.place - b.place || b.count - a.count);
  return queue.map(({ type }, index) => ({
    type,
    date: days[Math.floor(((index + 0.5) * days.length) / queue.length)],
  }));
}
