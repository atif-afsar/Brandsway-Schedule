import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { assertLocal, env } from "./env";
import { migrate } from "./migrate-lib";

/** Runs PostgreSQL from node_modules, so nothing has to be installed on the computer. */
async function main() {
  const adminUrl = env("ADMIN_DATABASE_URL");
  assertLocal(adminUrl);
  const url = new URL(adminUrl);

  const server = new EmbeddedPostgres({
    databaseDir: ".data/postgres",
    user: url.username,
    password: url.password,
    port: Number(url.port),
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    // Much faster tests. Safe only because this database holds nothing but demo data.
    postgresFlags: ["-c", "fsync=off", "-c", "full_page_writes=off", "-c", "synchronous_commit=off"],
    onLog: () => {},
  });
  if (!existsSync(".data/postgres/PG_VERSION")) await server.initialise();
  await server.start();
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, async () => {
      await server.stop();
      process.exit(0);
    });
  }

  const root = new URL(adminUrl);
  root.pathname = "/postgres";
  const db = new Client({ connectionString: root.href });
  await db.connect();
  for (const name of [url.pathname.slice(1), "brandsway_test"]) {
    const { rowCount } = await db.query("select 1 from pg_database where datname = $1", [name]);
    if (!rowCount) await db.query(`create database "${name}"`);
  }
  await db.end();
  await migrate(adminUrl, env("DATABASE_URL"));
  console.log(`Local database ready on port ${url.port}. Press Ctrl+C to stop.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
