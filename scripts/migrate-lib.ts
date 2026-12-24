import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, escapeIdentifier, escapeLiteral } from "pg";

/** Creates the restricted app user if needed, then runs new migrations in order. */
export async function migrate(adminUrl: string, appUrl: string, log = console.log) {
  const app = new URL(appUrl);
  const user = decodeURIComponent(app.username);
  if (user !== "brandsway_app") throw new Error("DATABASE_URL must use the brandsway_app user.");

  const db = new Client({ connectionString: adminUrl });
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(727001)");
    const { rowCount } = await db.query("select 1 from pg_roles where rolname = $1", [user]);
    await db.query(
      `${rowCount ? "alter" : "create"} role ${escapeIdentifier(user)} login nosuperuser nobypassrls
       nocreatedb nocreaterole password ${escapeLiteral(decodeURIComponent(app.password))}`,
    );
    await db.query(`create schema if not exists migrations;
      create table if not exists migrations.applied (name text primary key, at timestamptz not null default now())`);
    const done = new Set((await db.query("select name from migrations.applied")).rows.map((r) => r.name));
    const dir = join(process.cwd(), "db", "migrations");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      await db.query("begin");
      try {
        await db.query(readFileSync(join(dir, name), "utf8"));
        await db.query("insert into migrations.applied (name) values ($1)", [name]);
        await db.query("commit");
        log(`Applied ${name}`);
      } catch (error) {
        await db.query("rollback");
        throw new Error(`Migration ${name} failed: ${(error as Error).message}`, { cause: error });
      }
    }
  } finally {
    await db.end();
  }
}
