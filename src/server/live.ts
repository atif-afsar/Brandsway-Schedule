import "server-only";
import { Client } from "pg";

/**
 * One database connection per server listens for changes and passes them to open browsers.
 * The message is only "something changed", so no data can leak here.
 */
type Listener = () => void;
type Hub = { listeners: Map<string, Set<Listener>>; started: boolean };
const store = globalThis as unknown as { brandswayLive?: Hub };
const hub: Hub = (store.brandswayLive ??= { listeners: new Map(), started: false });

function connect() {
  const db = new Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
  let ended = false;
  const retry = () => {
    if (ended) return;
    ended = true;
    db.end().catch(() => {});
    setTimeout(connect, 3000);
  };
  db.on("error", retry);
  db.on("end", retry);
  db.on("notification", ({ payload }) => hub.listeners.get(payload ?? "")?.forEach((tell) => tell()));
  db.connect()
    .then(() => db.query("listen changes"))
    // Anything missed while disconnected is picked up by telling everyone to look again.
    .then(() => hub.listeners.forEach((group) => group.forEach((tell) => tell())))
    .catch(retry);
}

export function onChange(agencyId: string, listener: Listener): () => void {
  if (!hub.started) {
    hub.started = true;
    connect();
  }
  const group = hub.listeners.get(agencyId) ?? new Set();
  hub.listeners.set(agencyId, group.add(listener));
  return () => void group.delete(listener);
}
