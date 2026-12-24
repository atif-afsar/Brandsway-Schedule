import { Client } from "pg";
import { DEMO_PASSWORD, loadDemo } from "./demo-lib";
import { assertLocal, env } from "./env";

async function main() {
  const url = env("ADMIN_DATABASE_URL");
  assertLocal(url);
  const db = new Client({ connectionString: url });
  await db.connect();
  await loadDemo(db);
  await db.end();
  console.log(`Demo data loaded. Sign in as owner@, manager@, hr@ or creator@example.com with "${DEMO_PASSWORD}".`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
