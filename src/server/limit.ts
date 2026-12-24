import "server-only";
import { Fail } from "./http";

/** Counts requests in memory. The app runs as one process, so nothing needs storing. */
const store = globalThis as unknown as { brandswayLimits?: Map<string, { count: number; until: number }> };
const counts = (store.brandswayLimits ??= new Map());

export function overLimit(key: string, max: number, seconds = 60): boolean {
  const now = Date.now();
  // Old entries are cleared now and then, so the list cannot grow for ever.
  if (counts.size > 5000) for (const [name, entry] of counts) if (entry.until < now) counts.delete(name);
  const entry = counts.get(key);
  if (!entry || entry.until < now) {
    counts.set(key, { count: 1, until: now + seconds * 1000 });
    return false;
  }
  return ++entry.count > max;
}
export function limit(key: string, max: number, seconds?: number) {
  if (overLimit(key, max, seconds)) throw new Fail("SLOW_DOWN");
}
