import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Person } from "../../scripts/demo-lib";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t?.close());

// Rows each role can read. The demo has 2 clients, with one of everything per client.
// "no" means PostgreSQL refuses the query outright.
const VISIBLE: Record<string, Partial<Record<Person, number | "no">>> = {
  agencies:            { owner: 1, manager: 1, hr: 1, creator: 1, former: 0 },
  profiles:            { owner: 8, manager: 8, hr: 8, creator: 8, former: 0 },
  user_roles:          { owner: 9, manager: 9, hr: 1, creator: 1, former: 0 },
  accounts:            { owner: "no", manager: "no", hr: "no", creator: "no", former: "no" },
  sessions:            { owner: "no", manager: "no", hr: "no", creator: "no", former: "no" },
  account_tokens:      { owner: "no", manager: "no", hr: "no", creator: "no", former: "no" },
  login_attempts:      { owner: "no", manager: "no", hr: "no", creator: "no", former: "no" },
  clients:             { owner: 2, manager: 2, hr: 2, creator: 0, former: 0 },
  package_items:       { owner: 2, manager: 2, hr: 2, creator: 0, former: 0 },
  client_billing:      { owner: 2, manager: 0, hr: 2, creator: 0, former: 0 },
  cycles:              { owner: 2, manager: 2, hr: 2, creator: 1, former: 0 },
  cycle_items:         { owner: 2, manager: 2, hr: 2, creator: 1, former: 0 },
  cycle_billing:       { owner: 2, manager: 0, hr: 2, creator: 0, former: 0 },
  payments:            { owner: 2, manager: 0, hr: 2, creator: 0, former: 0 },
  posts:               { owner: 2, manager: 2, hr: 0, creator: 1, former: 0 },
  post_versions:       { owner: 2, manager: 2, hr: 0, creator: 1, former: 0 },
  post_comments:       { owner: 2, manager: 2, hr: 0, creator: 1, former: 0 },
  approval_links:      { owner: 2, manager: 2, hr: 0, creator: 0, former: 0 },
  approval_link_posts: { owner: 2, manager: 2, hr: 0, creator: 0, former: 0 },
  notifications:       { owner: 1, manager: 1, hr: 1, creator: 1, former: 0 },
  activity_log:        { owner: 6, manager: 4, hr: 4, creator: 1, former: 0 },
};

describe("reading each table directly", () => {
  for (const [table, people] of Object.entries(VISIBLE)) {
    for (const [person, expected] of Object.entries(people) as [Person, number | "no"][]) {
      test(`${table}: ${person} sees ${expected}`, async () => {
        const read = t.as<{ n: number }>(t.demo.people[person], `select count(id)::int as n from ${table}`);
        if (expected === "no") await expect(read).rejects.toThrow(/permission denied/);
        else expect((await read)[0].n).toBe(expected);
      });
    }
  }

  test("every table is covered above and has row-level security on", async () => {
    const { rows } = await t.admin.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'",
    );
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
    expect(rows.map((r) => r.relname).sort()).toEqual(Object.keys(VISIBLE).sort());
  });

  test("nobody signed in means no rows", async () => {
    for (const table of ["profiles", "clients", "posts", "payments"]) {
      expect(await t.as(null, `select id from ${table}`)).toEqual([]);
    }
  });
});

describe("what stays hidden", () => {
  test("a manager cannot reach a known payment or price by its id", async () => {
    const { payment, cycle } = t.demo.first;
    expect(await t.as(t.demo.people.manager, "select * from payments where id = $1", [payment])).toEqual([]);
    expect(await t.as(t.demo.people.manager, "select * from cycle_billing where cycle_id = $1", [cycle])).toEqual([]);
  });

  test("a creator cannot open a post assigned to someone else", async () => {
    const sql = "select id from posts where id = $1";
    expect(await t.as(t.demo.people.creator, sql, [t.demo.second.post])).toEqual([]);
    expect(await t.as(t.demo.people.creator, sql, [t.demo.first.post])).toHaveLength(1);
  });

  test("a creator gets basic client details only, without contacts", async () => {
    const rows = await t.as(t.demo.people.creator, "select * from app.client_basics()");
    expect(rows.map((r) => r.name)).toEqual(["Sample Clinic"]);
    expect(Object.keys(rows[0]).join()).not.toMatch(/contact|phone|billing/);
  });

  test("phone numbers and approval link hashes cannot be selected", async () => {
    await expect(t.as(t.demo.people.creator, "select phone from profiles")).rejects.toThrow(/permission denied/);
    await expect(t.as(t.demo.people.manager, "select token_hash from approval_links")).rejects.toThrow(/permission denied/);
  });

  test("two roles add together", async () => {
    expect(await t.as(t.demo.people.both, "select id from posts")).toHaveLength(2);
    expect(await t.as(t.demo.people.both, "select id from payments")).toHaveLength(0);
  });
});

describe("writing", () => {
  test("no table can be changed directly, even by the owner", async () => {
    for (const table of Object.keys(VISIBLE)) {
      for (const sql of [
        `delete from ${table}`,
        `update ${table} set created_at = now()`,
        `insert into ${table} default values`,
        `truncate ${table}`,
      ]) {
        await expect(t.as(t.demo.people.owner, sql), sql).rejects.toThrow(/permission denied/);
      }
    }
  });

  test("internal helper functions cannot be called", async () => {
    await expect(t.as(t.demo.people.manager, "select app.set_roles($1, '{owner}')", [t.demo.people.manager])).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      t.as(t.demo.people.manager, "select app.log('post', $1, null, 'x', null, null)", [t.demo.first.post]),
    ).rejects.toThrow(/permission denied/);
  });

  test("the app's database user cannot switch the rules off", async () => {
    const { rows } = await t.admin.query("select rolsuper, rolbypassrls from pg_roles where rolname = 'brandsway_app'");
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });
});

describe("data rules", () => {
  const insertCycle = (start: string, end: string) =>
    t.admin.query("insert into cycles (agency_id, client_id, start_date, end_date) values ($1, $2, $3, $4)", [
      t.demo.agency,
      t.demo.first.client,
      start,
      end,
    ]);

  test("cycles cannot overlap, but can touch", async () => {
    await expect(insertCycle("2027-01-11", "2027-02-11")).rejects.toThrow(/cycles_no_overlap/);
    await expect(insertCycle("2027-02-12", "2027-02-12")).rejects.toThrow(/cycles_dates_in_order/);
    await insertCycle("2027-01-12", "2027-02-12");
  });

  test("payments must be positive and are never deleted", async () => {
    const { payment } = t.demo.first;
    await expect(t.admin.query("update payments set amount_paise = 0 where id = $1", [payment])).rejects.toThrow(/check/);
    await expect(t.admin.query("delete from payments where id = $1", [payment])).rejects.toThrow(/cannot be deleted/);
  });

  test("a discount cannot be more than the price", async () => {
    await expect(
      t.admin.query("update cycle_billing set discount_paise = price_paise + 1 where cycle_id = $1", [t.demo.first.cycle]),
    ).rejects.toThrow(/discount_within_price/);
  });

  test("a post cannot use another client's cycle", async () => {
    await expect(
      t.admin.query("update posts set cycle_id = $1 where id = $2", [t.demo.second.cycle, t.demo.first.post]),
    ).rejects.toThrow(/foreign key/);
  });

  test("history cannot be rewritten", async () => {
    await expect(t.admin.query("update activity_log set action = 'x'")).rejects.toThrow(/cannot be updated/);
  });
});
