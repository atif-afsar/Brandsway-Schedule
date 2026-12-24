import "server-only";
import { Client } from "pg";

/**
 * One database connection per server listens for changes and passes them to open browsers.
 * The message is only "something changed", so no data can leak here.
 */
type Listener = () => void;
type Hub = {
  listeners: Map<string, Set<Listener>>;
  started: boolean;
  /** When each agency last changed, and since when nothing has been missed. */
  changed: Map<string, number>;
  since: number;
};
const store = globalThis as unknown as { brandswayLive?: Hub };
const hub: Hub = (store.brandswayLive ??= { listeners: new Map(), started: false, changed: new Map(), since: Infinity });

function connect() {
  const db = new Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
  let ended = false;
  const retry = () => {
    if (ended) return;
    ended = true;
    hub.since = Infinity;
    db.end().catch(() => {});
    setTimeout(connect, 3000);
  };
  db.on("error", retry);
  db.on("end", retry);
  db.on("notification", ({ payload = "" }) => {
    hub.changed.set(payload, Date.now());
    hub.listeners.get(payload)?.forEach((tell) => tell());
  });
  db.connect()
    .then(() => db.query("listen changes"))
    // Anything missed while disconnected is picked up by telling everyone to look again.
    .then(() => (hub.since = Date.now()))
    .then(() => hub.listeners.forEach((group) => group.forEach((tell) => tell())))
    .catch(retry);
}

/** Whether anything may have changed after a page was drawn. When unsure, the answer is yes. */
export const changedSince = (agencyId: string, drawn: number) => drawn < hub.since || (hub.changed.get(agencyId) ?? 0) >= drawn;

export function onChange(agencyId: string, listener: Listener): () => void {
  if (!hub.started) {
    hub.started = true;
    connect();
  }
  const group = hub.listeners.get(agencyId) ?? new Set();
  hub.listeners.set(agencyId, group.add(listener));
  return () => void group.delete(listener);
}
