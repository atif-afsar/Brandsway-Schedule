import { Client } from "pg";
import { cycleEnd, spreadSlots, type Package } from "../src/lib/cycles";
import { addDays, today } from "../src/lib/dates";
import { DEMO_PASSWORD, loadDemo } from "./demo-lib";
import { assertLocal, env } from "./env";

const MORE: [name: string, pack: Package, startedDaysAgo: number, price: number | null][] = [
  ["Blue Lotus Yoga", { post: 8, reel: 4, carousel: 1 }, 26, 18_000],
  ["Corner Cafe", { post: 12, reel: 6, story: 8 }, 9, 25_000],
  ["Maple Dental Care", { post: 6, reel: 2, carousel: 2 }, 17, null],
  ["Northside Furniture", { post: 10, reel: 8, carousel: 4 }, 2, 1_25_000],
];

/** A few more clients at different points of their month, so the screens look real. */
async function addDemoClients(db: Client, owner: string) {
  const now = today();
  for (const [name, pack, ago, price] of MORE) {
    const start = addDays(now, -ago);
    const end = cycleEnd(start);
    await db.query("begin");
    await db.query("select set_config('app.profile_id', $1, true)", [owner]);
    await db.query("select app.client_create($1, $2, $3, $4, $5, $6)", [
      { name, platforms: ["instagram", "facebook"], brand_colors: [], whatsapp_group_name: `${name} content` },
      pack,
      start,
      end,
      JSON.stringify(spreadSlots(pack, start, end, now)),
      { price_paise: price && price * 100, due_date: start },
    ]);
    await db.query("commit");
  }
}

async function main() {
  const url = env("ADMIN_DATABASE_URL");
  assertLocal(url);
  const db = new Client({ connectionString: url });
  await db.connect();
  const { people } = await loadDemo(db);
  await addDemoClients(db, people.owner);
  await db.end();
  console.log(`Demo data loaded. Sign in as owner@, manager@, hr@ or creator@example.com with "${DEMO_PASSWORD}".`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
