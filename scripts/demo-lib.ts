import type { Client } from "pg";
import { hashPassword } from "../src/server/passwords";

/** Invented people, clients and amounts. Local use only. */
export const DEMO_PASSWORD = "demo-password";

const PEOPLE = {
  owner: { name: "Kabir Rao", job: "Founder", roles: ["owner"], phone: "+91 90000 00001" },
  manager: { name: "Meera Joshi", job: "Social media manager", roles: ["manager"], phone: "+91 90000 00002" },
  hr: { name: "Ritu Sethi", job: "HR and accounts", roles: ["hr"], phone: "+91 90000 00003" },
  creator: { name: "Dev Nair", job: "Graphic designer", roles: ["creator"], phone: "+91 90000 00004" },
  creator2: { name: "Zoya Mirza", job: "Video editor", roles: ["creator"], phone: null },
  both: { name: "Ishaan Bose", job: "Senior designer", roles: ["manager", "creator"], phone: "+91 90000 00006" },
  former: { name: "Tara Pillai", job: "Caption writer", roles: ["creator"], phone: null },
  invited: { name: "Neel Kulkarni", job: "Reel editor", roles: ["creator"], phone: null },
} as const;
export type Person = keyof typeof PEOPLE;

/** Empties the database and fills it with demo data. Returns the ids that tests need. */
export async function loadDemo(db: Client) {
  const password = await hashPassword(DEMO_PASSWORD);
  // truncate skips the row-level "never delete" triggers, which only this local script needs.
  // Loading demo data is not news for the demo people.
  await db.query("select set_config('app.quiet', 'on', false)");
  await db.query("truncate agencies, login_attempts cascade");
  const one = async (sql: string, params: unknown[]): Promise<string> => (await db.query(sql, params)).rows[0].id;

  const agency = await one("insert into agencies (name) values ($1) returning id", ["Demo Agency"]);
  const people = {} as Record<Person, string>;
  for (const [key, person] of Object.entries(PEOPLE) as [Person, (typeof PEOPLE)[Person]][]) {
    const account = await one("insert into accounts (agency_id, email, password_hash) values ($1, $2, $3) returning id", [
      agency,
      `${key}@example.com`,
      key === "invited" ? null : password,
    ]);
    people[key] = await one(
      `insert into profiles (agency_id, user_id, full_name, job_title, phone, is_active)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [agency, account, person.name, person.job, person.phone, key !== "former"],
    );
    for (const role of person.roles) {
      await db.query("insert into user_roles (agency_id, profile_id, role) values ($1, $2, $3)", [agency, people[key], role]);
    }
  }

  const makeClient = async (name: string, assignee: string) => {
    const client = await one(
      `insert into clients (agency_id, name, contact_name, contact_phone, platforms, billing_day)
       values ($1, $2, 'Demo Contact', '+91 90000 00099', '{instagram}', 12) returning id`,
      [agency, name],
    );
    await db.query("insert into package_items (agency_id, client_id, post_type, quantity) values ($1, $2, 'post', 8)", [
      agency,
      client,
    ]);
    await db.query("insert into client_billing (agency_id, client_id, default_price_paise) values ($1, $2, 2000000)", [
      agency,
      client,
    ]);
    const cycle = await one(
      `insert into cycles (agency_id, client_id, start_date, end_date, status)
       values ($1, $2, '2026-12-12', '2027-01-12', 'active') returning id`,
      [agency, client],
    );
    await db.query("insert into cycle_items (agency_id, cycle_id, post_type, quantity) values ($1, $2, 'post', 8)", [
      agency,
      cycle,
    ]);
    await db.query(
      "insert into cycle_billing (agency_id, cycle_id, price_paise, due_date) values ($1, $2, 2000000, '2026-12-12')",
      [agency, cycle],
    );
    const payment = await one(
      `insert into payments (agency_id, cycle_id, amount_paise, paid_on, method, recorded_by)
       values ($1, $2, 1000000, '2026-12-12', 'upi', $3) returning id`,
      [agency, cycle, people.hr],
    );
    const post = await one(
      `insert into posts (agency_id, client_id, cycle_id, type, topic, caption, publish_date, assignee_id)
       values ($1, $2, $3, 'post', $4, 'Demo caption', '2026-12-28', $5) returning id`,
      [agency, client, cycle, `${name} winter offer`, assignee],
    );
    await db.query(
      "insert into post_comments (agency_id, post_id, author_id, body) values ($1, $2, $3, 'Internal demo note')",
      [agency, post, people.manager],
    );
    await db.query(
      "insert into post_versions (agency_id, post_id, version_no, caption, created_by) values ($1, $2, 1, 'Demo caption', $3)",
      [agency, post, assignee],
    );
    const link = await one(
      `insert into approval_links (agency_id, client_id, token_hash, expires_at, created_by)
       values ($1, $2, sha256($3::text::bytea), now() + interval '14 days', $4) returning id`,
      [agency, client, name, people.manager],
    );
    await db.query("insert into approval_link_posts (agency_id, link_id, post_id) values ($1, $2, $3)", [agency, link, post]);
    for (const [type, entity, financial] of [
      ["client", client, false],
      ["payment", payment, true],
      ["post", post, false],
    ] as const) {
      await db.query(
        `insert into activity_log (agency_id, actor_label, entity_type, entity_id, client_id, action, is_financial)
         values ($1, 'Demo', $2, $3, $4, 'demo', $5)`,
        [agency, type, entity, client, financial],
      );
    }
    return { client, cycle, payment, post };
  };

  const first = await makeClient("Sample Clinic", people.creator);
  const second = await makeClient("Example Bakery", people.creator2);
  for (const id of [people.owner, people.manager, people.hr, people.creator]) {
    await db.query("insert into notifications (agency_id, recipient_id, type, dedupe_key) values ($1, $2, 'demo', $3)", [
      agency,
      id,
      `demo:${id}`,
    ]);
  }
  await db.query("select set_config('app.quiet', '', false)");
  return { agency, people, first, second };
}
