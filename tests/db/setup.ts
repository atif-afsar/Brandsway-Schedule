import { Client, type QueryResultRow } from "pg";
import { assertLocal, env } from "../../scripts/env";
import { loadDemo } from "../../scripts/demo-lib";
import { migrate } from "../../scripts/migrate-lib";

export const testUrl = (name: "ADMIN_DATABASE_URL" | "DATABASE_URL") => {
  const url = new URL(env(name));
  url.pathname = "/brandsway_test";
  assertLocal(url.href);
  return url.href;
};

/** A clean test database, plus a helper that queries as a given person through the app's own user. */
export async function openTestDb() {
  await migrate(testUrl("ADMIN_DATABASE_URL"), testUrl("DATABASE_URL"), () => {});
  const admin = new Client({ connectionString: testUrl("ADMIN_DATABASE_URL") });
  const app = new Client({ connectionString: testUrl("DATABASE_URL") });
  await admin.connect();
  await app.connect();
  const demo = await loadDemo(admin);

  async function as<Row extends QueryResultRow = QueryResultRow>(member: string | null, sql: string, params: unknown[] = []) {
    await app.query("begin");
    try {
      await app.query("select set_config('app.profile_id', $1, true)", [member ?? ""]);
      const { rows } = await app.query<Row>(sql, params);
      await app.query("commit");
      return rows;
    } catch (error) {
      await app.query("rollback");
      throw error;
    }
  }
  const close = async () => {
    await app.end();
    await admin.end();
  };
  return { admin, demo, as, close };
}
export type TestDb = Awaited<ReturnType<typeof openTestDb>>;
