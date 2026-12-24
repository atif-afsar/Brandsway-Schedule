import "server-only";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Keep dates as "2026-12-24" text. JavaScript Date would shift them by time zone.
types.setTypeParser(types.builtins.DATE, (value) => value);
// Paise and counts stay far below the largest safe whole number.
types.setTypeParser(types.builtins.INT8, Number);

const store = globalThis as unknown as { brandswayPool?: Pool };

function pool(): Pool {
  if (!store.brandswayPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    store.brandswayPool = new Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
    store.brandswayPool.on("error", (error) => console.error("Database connection lost:", error.message));
  }
  return store.brandswayPool;
}

export type Db = <Row extends QueryResultRow>(sql: string, params?: unknown[]) => Promise<Row[]>;

/** Runs work in one transaction as this member. PostgreSQL applies their permissions to every query. */
export async function asMember<T>(memberId: string | null, work: (db: Db) => Promise<T>): Promise<T> {
  const client: PoolClient = await pool().connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    await client.query("select set_config('app.profile_id', $1, true)", [memberId ?? ""]);
    const result = await work(async (sql, params) => (await client.query(sql, params)).rows as never);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((e: Error) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
}

/** For login and one-time links, before anyone is signed in. */
export const asVisitor = <T>(work: (db: Db) => Promise<T>) => asMember(null, work);
