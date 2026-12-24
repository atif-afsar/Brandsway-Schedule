import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { addDays, today } from "../../src/lib/dates";
import { paymentRequest, paymentRows, planPayments, planProblems, type KnownClient, type PaymentEdits } from "../../src/lib/import";
import type { PaymentRow } from "../../src/lib/sheet";
import { runDaily } from "../../src/server/daily";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
const now = today();
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
  // A month that covers today, whatever day the tests run on.
  await t.admin.query("update posts set publish_date = $1", [addDays(now, 4)]);
  await t.admin.query("update cycles set start_date = $1, end_date = $2", [addDays(now, -10), addDays(now, 20)]);
});
afterAll(() => t?.close());
const count = async (table: string, where = "true") => Number((await t.admin.query(`select count(*) n from ${table} where ${where}`)).rows[0].n);

describe("content import", () => {
  const row = (more: object = {}) => ({ type: "post", date: now, topic: "From the sheet", caption: null, assignee_id: null, status: "idea", live_url: null, repeat: false, ...more });
  const load = (rows: object[], months: object[] = [], who = t.demo.people.manager) =>
    t.as<{ n: number }>(who, "select app.import_content($1, $2, $3) as n", [t.demo.first.client, JSON.stringify(months), JSON.stringify(rows)]);
  const mine = () => count("posts", `client_id = '${t.demo.first.client}'`);

  test("saves everything, fills empty slots first, and alerts nobody", async () => {
    const { first, people } = t.demo;
    await t.admin.query("insert into posts (agency_id, client_id, cycle_id, type, publish_date) values ($1, $2, $3, 'post', $4)", [t.demo.agency, first.client, first.cycle, addDays(now, 1)]);
    const before = await mine();
    const alerts = await count("notifications");
    await load([row({ assignee_id: people.creator2, status: "posted", live_url: "https://example.com/p" }), row({ topic: "Second" })]);
    expect(await mine()).toBe(before + 1);
    expect(await count("notifications")).toBe(alerts);
    expect(await count("posts", "topic = 'From the sheet' and status = 'posted' and live_url is not null")).toBe(1);
  });

  test("adds past months, but never beside or after the current one", async () => {
    const start = addDays(now, -40);
    const month = { start_date: start, end_date: addDays(now, -10) };
    await load([row({ date: addDays(now, -20) }), row({ date: addDays(now, -21), type: "reel" })], [month]);
    expect(await count("cycles", "status = 'completed'")).toBe(1);
    expect(await count("cycle_billing")).toBe(2);
    await expect(load([row({ topic: "x" })], [{ start_date: addDays(now, -50), end_date: addDays(now, -35) }])).rejects.toThrow("CYCLE_OVERLAP");
    await expect(load([row({ topic: "x" })], [{ start_date: addDays(now, 20), end_date: addDays(now, 50) }])).rejects.toThrow("MONTH_NOT_PAST");
  });

  test("one bad row saves nothing", async () => {
    const before = await mine();
    await expect(load([row(), row({ topic: "Later", date: addDays(now, 60) })])).rejects.toThrow("NO_CYCLE_FOR_DATE");
    await expect(load([row(), row({ topic: "Later", assignee_id: t.demo.people.former })])).rejects.toThrow("CANNOT_ASSIGN");
    await expect(load([row(), row({ topic: "Later", status: "approved" })])).rejects.toThrow("FORBIDDEN");
    expect(await mine()).toBe(before);
  });

  test("the same import twice is refused, unless repeats are asked for", async () => {
    await load([row()]);
    await expect(load([row({ topic: " from THE sheet " })])).rejects.toThrow("IMPORT_REPEAT");
    await load([row({ repeat: true })]);
    expect(await count("posts", "topic = 'From the sheet'")).toBe(2);
  });

  test("HR and creators cannot import content", async () => {
    for (const who of [t.demo.people.hr, t.demo.people.creator]) await expect(load([row()], [], who)).rejects.toThrow("FORBIDDEN");
  });
});

describe("payment import", () => {
  const source = (more: Partial<PaymentRow>): PaymentRow => ({ row: 2, client: "Cedar Cafe", start: addDays(now, -5), end: addDays(now, 25), received: null, advance: null, advanceDate: null, unread: [], ...more });
  const known = async (): Promise<KnownClient[]> => {
    const { rows } = await t.admin.query("select id from clients where name = 'Sample Clinic'");
    return [{ id: rows[0].id, name: "Sample Clinic", months: [{ id: "", start: addDays(now, -10), end: addDays(now, 20), status: "active", charged: true, price: 2_000_000, payments: [{ amount: 1_000_000, paidOn: "2026-12-12" }] }] }];
  };
  const load = (body: ReturnType<typeof paymentRequest>, who = t.demo.people.hr) =>
    t.as(who, "select app.import_payments($1)", [JSON.stringify(paymentRows(body, now))]);
  const none: PaymentEdits = { clients: {}, rows: {} };

  test("a percentage needs a price, and a received date needs an amount", async () => {
    const rows = [source({ received: addDays(now, -2), advance: { share: 0.5 }, advanceDate: addDays(now, -6) })];
    const plan = (edits: PaymentEdits) => planPayments(rows, [], edits, now);
    expect(plan(none)[0].rows[0].payments.map((p) => p.problem)).toEqual(["Enter the price first, because the advance is a percentage.", "Enter the amount received."]);
    const ready = plan({ clients: { "Cedar Cafe": { price: "20,000" } }, rows: { 2: { received: "4000" } } });
    expect(planProblems(ready)).toBe(0);
    expect(ready[0].rows[0].payments.map((p) => p.amount)).toEqual([1_000_000, 400_000]);

    await load(paymentRequest(ready, "upi", () => randomUUID()));
    const { rows: saved } = await t.admin.query(
      `select c.status, y.status as month, y.renewal_decision, b.price_paise::int, (select sum(amount_paise)::int from payments where cycle_id = y.id) as paid
       from clients c join cycles y on y.client_id = c.id join cycle_billing b on b.cycle_id = y.id where c.name = 'Cedar Cafe'`,
    );
    expect(saved).toEqual([{ status: "active", month: "active", renewal_decision: "pending", price_paise: 2_000_000, paid: 1_400_000 }]);
  });

  test("several months for one client keep their order, and the last one waits for a decision", async () => {
    const rows = [source({ row: 3, start: addDays(now, -65), end: addDays(now, -35) }), source({ row: 2, start: addDays(now, -35), end: addDays(now, -5) }), source({ row: 4 })];
    await load(paymentRequest(planPayments(rows, [], none, now), "cash", () => randomUUID()));
    const { rows: saved } = await t.admin.query("select y.status, y.renewal_decision, b.price_paise from cycles y join clients c on c.id = y.client_id join cycle_billing b on b.cycle_id = y.id where c.name = 'Cedar Cafe' order by y.start_date");
    expect(saved).toEqual([
      { status: "completed", renewal_decision: "renew", price_paise: null },
      { status: "completed", renewal_decision: "renew", price_paise: null },
      { status: "active", renewal_decision: "pending", price_paise: null },
    ]);
  });

  test("an existing month keeps its price, and money already recorded is not added again", async () => {
    const clients = await known();
    const rows = [source({ client: "sample clinic", received: "2026-12-12" })];
    const plan = planPayments(rows, clients, { clients: { "sample clinic": { price: "99" } }, rows: { 2: { received: "10,000" } } }, now);
    expect(plan[0].rows[0]).toMatchObject({ price: 2_000_000, payments: [{ repeat: true }] });
    await load(paymentRequest(plan, "upi", () => randomUUID()));
    expect(await count("payments")).toBe(2);
    expect(await count("cycle_billing", "price_paise = 2000000")).toBe(2);
    // The database refuses it too, if the page was out of date.
    clients[0].months[0].payments = [];
    const stale = planPayments(rows, clients, { clients: {}, rows: { 2: { received: "10,000" } } }, now);
    await expect(load(paymentRequest(stale, "upi", () => randomUUID()))).rejects.toThrow("IMPORT_REPEAT");
  });

  test("problems are caught in the preview and again by the database, saving nothing", async () => {
    const clients = await known();
    const later = source({ client: "Sample Clinic", start: addDays(now, 20), end: addDays(now, 50) });
    expect(planProblems(planPayments([later], clients, none, now))).toBe(1);
    expect(planProblems(planPayments([source({}), source({ row: 3, start: addDays(now, 25), end: addDays(now, 55) })], [], none, now))).toBe(1);
    const good = planPayments([source({})], [], none, now);
    const bad = planPayments([source({ client: "Fern Gym", received: addDays(now, 3) })], [], { clients: {}, rows: { 2: { received: "100" } } }, now);
    expect(planProblems(bad)).toBe(1);
    await expect(load(paymentRequest([...good, ...bad], "upi", () => randomUUID()))).rejects.toThrow("FUTURE_PAYMENT");
    expect(await count("clients")).toBe(2);
  });

  test("social managers and creators cannot import payments", async () => {
    const body = paymentRequest(planPayments([source({})], [], none, now), "upi", () => randomUUID());
    for (const who of [t.demo.people.manager, t.demo.people.creator]) await expect(load(body, who)).rejects.toThrow("FORBIDDEN");
  });
});

describe("notifications", () => {
  const alerts = async (person: string) => (await t.as<{ type: string }>(person, "select type from notifications where type <> 'demo' order by created_at, type")).map((row) => row.type);
  const status = (who: string, from: string, to: string, note: string | null = null) =>
    t.as(who, "select app.post_set_status($1, $2, $3, $4, null)", [t.demo.first.post, from, to, note]);

  test("each event reaches the right people, and never the person who did it", async () => {
    const { manager, creator, creator2, hr, owner, both } = t.demo.people;
    await status(creator, "idea", "in_progress");
    await status(creator, "in_progress", "internal_review");
    expect(await alerts(manager)).toEqual(["review"]);
    expect(await alerts(both)).toEqual(["review"]);
    await status(manager, "internal_review", "changes_needed", "Bigger");
    expect(await alerts(creator)).toEqual(["changes"]);
    await t.as(manager, "select app.post_update($1, $2, null, false)", [t.demo.first.post, { assignee_id: creator2 }]);
    expect(await alerts(creator2)).toEqual(["assigned"]);
    expect([...(await alerts(hr)), ...(await alerts(owner))]).toEqual([]);
  });

  test("a client's answer reaches the managers and the creator once", async () => {
    const { manager, creator } = t.demo.people;
    await t.admin.query("update posts set status = 'in_progress' where id = $1", [t.demo.first.post]);
    await status(creator, "in_progress", "internal_review");
    const token = Buffer.alloc(32, 7);
    await t.as(manager, "select app.approval_create($1, $2)", [[t.demo.first.post], token]);
    await t.as(null, "select app.approval_answer($1, $2, 'changes_needed', 'Rohan', 'New logo')", [token, t.demo.first.post]);
    expect(await alerts(manager)).toEqual(["review", "client_changes_needed"]);
    expect(await alerts(creator)).toEqual(["client_changes_needed"]);
  });

  test("without a social manager, the owner gets the review alerts", async () => {
    await t.admin.query("delete from user_roles where role = 'manager'");
    await status(t.demo.people.creator, "idea", "in_progress");
    await status(t.demo.people.creator, "in_progress", "internal_review");
    expect(await alerts(t.demo.people.owner)).toEqual(["review"]);
  });

  test("the daily job sends each date alert once, however often it runs", async () => {
    const { owner, hr, manager, creator } = t.demo.people;
    await t.admin.query("update posts set publish_date = $2 where id = $1", [t.demo.first.post, addDays(now, -1)]);
    await t.admin.query("update cycles set end_date = $2 where id = $1", [t.demo.first.cycle, addDays(now, 7)]);
    await t.admin.query("update cycle_billing set due_date = $2 where cycle_id = $1", [t.demo.first.cycle, addDays(now, -1)]);
    await t.admin.query("update cycle_billing set due_date = $2 where cycle_id = $1", [t.demo.second.cycle, addDays(now, 1)]);
    const run = () => runDaily((async (sql: string, params?: unknown[]) => (await t.admin.query(sql, params)).rows) as never);
    for (let i = 0; i < 3; i++) await run();
    expect((await alerts(owner)).sort()).toEqual(["ending_week", "overdue"]);
    expect(await alerts(hr)).toEqual(["overdue"]);
    expect(await alerts(manager)).toEqual(["late"]);
    expect(await alerts(creator)).toEqual(["late"]);
    await t.admin.query("update cycles set end_date = $2 where id = $1", [t.demo.first.cycle, addDays(now, 1)]);
    await run();
    await run();
    expect((await alerts(owner)).sort()).toEqual(["ending_tomorrow", "ending_week", "overdue"]);
  });

  test("people can read and clear only their own", async () => {
    const { manager, hr } = t.demo.people;
    const [{ id }] = await t.as<{ id: string }>(hr, "select id from notifications");
    await t.as(manager, "select app.notifications_read($1)", [[id]]);
    expect(await count("notifications", "read_at is not null")).toBe(0);
    await t.as(hr, "select app.notifications_read($1)", [[id]]);
    expect(await count("notifications", "read_at is not null")).toBe(1);
  });
});
