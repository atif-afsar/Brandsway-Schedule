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
      JSON.stringify(spreadSlots(pack, start, end, start)),
      { price_paise: price && price * 100, due_date: start },
    ]);
    await db.query("commit");
  }
}

const TOPICS = [
  "Meet the team", "Weekend offer", "Behind the scenes", "Customer story", "Three quick tips", "New Year greeting",
  "Before and after", "Frequently asked questions", "How it is made", "Festive hours", "This month's favourite", "Myth or fact",
];

/** Moves the demo posts along, so every status, late work and unassigned work can be seen. */
async function addDemoWork(db: Client, team: string[], reviewer: string) {
  const now = today();
  const { rows } = await db.query<{ id: string; publish_date: string }>(
    "select id, publish_date::text from posts where topic is null order by publish_date, id",
  );
  const past = ["posted", "posted", "posted", "posted", "posted", "posted", "approved", "in_progress"];
  const soon = ["approved", "sent_to_client", "internal_review", "changes_needed", "in_progress", "idea"];
  for (const [index, post] of rows.entries()) {
    const later = post.publish_date > addDays(now, 9);
    const status = post.publish_date < now ? past[index % past.length] : later ? "idea" : soon[index % soon.length];
    await db.query(
      `update posts set status = $2, topic = $3, assignee_id = $4, caption = $5, live_url = $6,
         status_changed_at = now() - ($7 || ' hours')::interval where id = $1`,
      [
        post.id,
        status,
        later && index % 3 === 0 ? null : TOPICS[index % TOPICS.length],
        later && index % 4 === 0 ? null : team[index % team.length],
        status === "idea" ? null : "Demo caption for this post.",
        status === "posted" ? "https://www.instagram.com/" : null,
        (index % 5) * 9,
      ],
    );
    if (status === "changes_needed")
      await db.query(
        `insert into post_comments (agency_id, post_id, author_id, body)
         select agency_id, id, $2, 'Please make the heading larger and use the new logo.' from posts where id = $1`,
        [post.id, reviewer],
      );
  }
}

async function main() {
  const url = env("ADMIN_DATABASE_URL");
  assertLocal(url);
  const db = new Client({ connectionString: url });
  await db.connect();
  const { people } = await loadDemo(db);
  await addDemoClients(db, people.owner);
  await addDemoWork(db, [people.creator, people.creator2, people.both], people.manager);
  await db.end();
  console.log(`Demo data loaded. Sign in as owner@, manager@, hr@ or creator@example.com with "${DEMO_PASSWORD}".`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
