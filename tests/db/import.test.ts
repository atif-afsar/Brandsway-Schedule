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

describe("calendar import", () => {
  const row = (more: object = {}) => ({ type: "post", date: now, topic: "From the sheet", caption: null, made_by: "Saba", assignee_id: null, status: "idea", live_url: null, asset_url: null, ...more });
  const month = { start_date: addDays(now, -5), end_date: addDays(now, 25), status: "active" };
  const past = { start_date: addDays(now, -35), end_date: addDays(now, -5), status: "completed" };
  const load = async (rows: object[], { id = null as string | null, name = "Lantern Tea", ended = false, months = [month] as object[], who = t.demo.people.manager } = {}) =>
    (await t.as<{ added: number; updated: number; skipped: number; removed: number }>(who, "select * from app.import_calendar($1, $2, $3, 5, $4, $5, $6, $7, $8)", [id, name, ended, JSON.stringify({ post: 2 }), JSON.stringify(months), JSON.stringify(rows), addDays(now, -35), addDays(now, 24)]))[0];
  const idOf = async (name: string) => (await t.admin.query("select id from clients where name = $1", [name])).rows[0].id as string;

  test("a new client arrives with months, posts and designs, and alerts nobody", async () => {
    const alerts = await count("notifications");
    const link = "https://drive.google.com/file/d/demo";
    expect(await load([row({ date: addDays(now, -20), status: "posted" }), row({ asset_url: link, status: "internal_review" }), row({ topic: null, date: addDays(now, 3) })], { months: [past, month] })).toEqual({ added: 3, updated: 0, skipped: 0, removed: 0 });
    const id = await idOf("Lantern Tea");
    expect(await count("posts", `client_id = '${id}'`)).toBe(3);
    expect(await count("post_versions", `asset_url = '${link}'`)).toBe(1);
    expect(await count("notifications")).toBe(alerts);
    expect((await t.admin.query("select status, renewal_decision d from cycles where client_id = $1 order by start_date", [id])).rows).toEqual([{ status: "completed", d: "renew" }, { status: "active", d: "pending" }]);
    expect(await count("cycle_billing b join cycles y on y.id = b.cycle_id", `y.client_id = '${id}' and b.price_paise is null`)).toBe(2);
  });

  test("the same file again changes nothing, and a newer file only adds and completes", async () => {
    const rows = [row(), row({ topic: null, date: addDays(now, 2) }), row({ topic: null, date: addDays(now, 2) })];
    await load(rows);
    const id = await idOf("Lantern Tea");
    expect(await load(rows, { id })).toEqual({ added: 0, updated: 0, skipped: 0, removed: 0 });
    // Work done in the app is never undone by the sheet.
    await t.admin.query("update posts set status = 'approved' where client_id = $1 and topic = 'From the sheet'", [id]);
    expect(await load(rows, { id })).toEqual({ added: 0, updated: 0, skipped: 0, removed: 0 });
    expect(await load([row({ status: "posted" }), row({ topic: "Now it has a topic", date: addDays(now, 2) }), rows[2], row({ topic: "New", type: "reel" }), row({ topic: "Too far", date: addDays(now, 80) })], { id })).toEqual({ added: 1, updated: 2, skipped: 1, removed: 0 });
    expect(await count("posts", `client_id = '${id}'`)).toBe(4);
    expect(await count("posts", `client_id = '${id}' and status = 'posted'`)).toBe(1);
  });

  test("an edited file changes the same posts, and keeps what was done in the app", async () => {
    const day = (offset: number) => addDays(now, offset);
    await load([row({ topic: "One", date: day(1) }), row({ topic: "Two", date: day(1), type: "reel" }), row({ topic: "Three", date: day(2) }), row({ topic: "Four", date: day(3) }), row({ topic: "Five", date: day(4) })]);
    const id = await idOf("Lantern Tea");
    const ids = async () => Object.fromEntries((await t.admin.query("select topic, id from posts where client_id = $1", [id])).rows.map((post) => [post.topic, post.id]));
    const first = await ids();
    // In the app: Three gets a caption, and Four gets other words.
    await t.as(t.demo.people.manager, "select app.post_update($1, $2, null, false)", [first.Three, { caption: "Written here" }]);
    await t.as(t.demo.people.manager, "select app.post_update($1, $2, null, false)", [first.Four, { topic: "Four, better" }]);
    // In the sheet: One has new words, Two is now a carousel, Three and Five are gone.
    const link = "https://drive.google.com/file/d/new";
    const edited = [row({ topic: "Two", date: day(1), type: "carousel", made_by: "Noor" }), row({ topic: "One, new words", date: day(1), asset_url: link }), row({ topic: "Four", date: day(3) })];
    expect(await load(edited, { id })).toEqual({ added: 0, updated: 2, skipped: 0, removed: 1 });
    expect(await load(edited, { id })).toEqual({ added: 0, updated: 0, skipped: 0, removed: 0 });
    const { rows } = await t.admin.query("select p.id, topic, type, made_by, line, v.asset_url from posts p left join post_versions v on v.id = current_version_id where client_id = $1 order by publish_date, line", [id]);
    expect(rows).toEqual([
      { id: first.Two, topic: "Two", type: "carousel", made_by: "Noor", line: 1, asset_url: null },
      { id: first.One, topic: "One, new words", type: "post", made_by: "Saba", line: 2, asset_url: link },
      { id: first.Three, topic: "Three", type: "post", made_by: "Saba", line: 3, asset_url: null },
      { id: first.Four, topic: "Four, better", type: "post", made_by: "Saba", line: 3, asset_url: null },
    ]);
    // A tick taken away in the sheet is taken away here.
    await load([row({ topic: "Four", date: day(3), status: "posted" })], { id });
    await load([row({ topic: "Four", date: day(3) })], { id });
    expect(await count("posts", `id = '${first.Four}' and status = 'idea'`)).toBe(1);
  });

  test("the app never makes up days for a client from a sheet", async () => {
    await load([row(), row({ topic: null, date: addDays(now, 2) })], { months: [{ ...month, end_date: addDays(now, 3) }] });
    const id = await idOf("Lantern Tea");
    const app = async (sql: string, params: unknown[]) => t.as(null, sql, params);
    await runDaily(app as never);
    expect(await count("cycles", `client_id = '${id}' and status = 'draft'`)).toBe(1);
    expect(await count("posts", `client_id = '${id}'`)).toBe(2);
  });

  test("a client added by hand fills their empty slots first", async () => {
    const { first, agency } = t.demo;
    await t.admin.query("insert into posts (agency_id, client_id, cycle_id, type, publish_date) values ($1, $2, $3, 'post', $4)", [agency, first.client, first.cycle, addDays(now, 1)]);
    const before = await count("posts", `client_id = '${first.client}'`);
    const months = await count("cycles");
    expect(await load([row()], { id: first.client })).toMatchObject({ added: 0, updated: 1 });
    expect(await count("posts", `client_id = '${first.client}'`)).toBe(before);
    // The month in the app keeps its own dates.
    expect(await count("cycles")).toBe(months);
  });

  test("an old client becomes inactive", async () => {
    await load([row({ date: addDays(now, -20), status: "cancelled" })], { ended: true, months: [past] });
    expect(await count("clients", "name = 'Lantern Tea' and status = 'inactive'")).toBe(1);
  });

  test("one bad row saves nothing, and only managers may import", async () => {
    await expect(load([row(), row({ assignee_id: t.demo.people.former })])).rejects.toThrow("CANNOT_ASSIGN");
    await expect(load([row({ status: "approved" })])).rejects.toThrow("FORBIDDEN");
    await expect(load([row()], { months: [{ ...month, status: "completed" }] })).rejects.toThrow("MONTH_NOT_PAST");
    for (const who of [t.demo.people.hr, t.demo.people.creator]) await expect(load([row()], { who })).rejects.toThrow("FORBIDDEN");
    expect(await count("clients", "name = 'Lantern Tea'")).toBe(0);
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
