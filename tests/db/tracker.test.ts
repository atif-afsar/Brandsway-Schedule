import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { addDays, today } from "../../src/lib/dates";
import type { KnownClient } from "../../src/lib/import";
import type { Cell, Grid } from "../../src/lib/sheet";
import { likelyClient, planTracker, readTracker, trackerRequest, trackerRows, type TrackerPlan, type TrackerRow } from "../../src/lib/tracker";
import { openTestDb, type TestDb } from "./setup";

const cell = (value: string | number): Cell => (typeof value === "number" ? { text: String(value), number: value } : { text: value });
const grid = (...rows: (string | number)[][]): Grid => ({ name: "Tracker", rows: rows.map((row) => row.map(cell)) });
const HEAD = ["Client", "Monthly Fee", "Due Date", "Status", "Received", "Balance", "Payment Mode", "Notes"];
const row = (more: Partial<TrackerRow>): TrackerRow => ({ row: 2, name: "Sample Clinic", fee: 1_000_000, due: "2026-10-12", received: 0, advance: false, method: "upi", note: null, unread: [], ...more });
const month = (start: string, end: string, more = {}): KnownClient["months"][number] => ({ id: start, start, end, status: "completed", charged: true, price: null, payments: [], ...more });

describe("reading a payment tracker", () => {
  test("fees, received money, modes and the month above the table", () => {
    const rows = readTracker(grid(["Month", "Oct 2026"], HEAD, ["Cedar", "₹15,000", "12 Oct 2026", "Partial", 5000.5, "", "Bank Transfer", "Call"], ["Fern", 8000, "", "Paid", "", "", "GPay", ""], ["Total", 23000]), "2026-12-25")!;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: "Cedar", fee: 1_500_000, due: "2026-10-12", received: 500_050, method: "bank", note: "Call" });
    // "Paid" without an amount is the whole fee, and the month above dates it.
    expect(rows[1]).toMatchObject({ due: "2026-10-01", received: 800_000, method: "upi" });
  });
  test("other sheets are not trackers, and unreadable amounts are named", () => {
    expect(readTracker(grid(["Date", "Client", "For Month", "Amount", "Type"], ["1 Oct 2026", "Cedar", "Oct", 5, "x"]), "2026-12-25")).toBeNull();
    expect(readTracker(grid(HEAD, ["Cedar", "ask", "soon", "", -5]), "2026-12-25")![0].unread).toEqual(["fee", "due date", "received amount"]);
  });
  test("a shorter or longer name finds its client only when there is one", () => {
    const clients = [{ name: "Cedar Locks" }, { name: "MINT" }, { name: "Olive Bar" }, { name: "Olive Farm" }, { name: "Fair Price" }];
    expect(likelyClient("cedar", clients)?.name).toBe("Cedar Locks");
    expect(likelyClient("Mint and other work", clients)?.name).toBe("MINT");
    expect(likelyClient("FairPrice", clients)?.name).toBe("Fair Price");
    expect(likelyClient("Olive", clients)).toBeNull();
    expect(likelyClient("Mi", clients)).toBeNull();
  });
});

describe("placing a payment in a month", () => {
  const now = "2026-12-25";
  const plan = (months: KnownClient["months"], more: Partial<TrackerRow> = {}) => planTracker([row(more)], [{ id: "a", name: "Sample Clinic", months }], {}, now)[0];
  test("the month that starts nearest the due date wins over the one that is ending", () => {
    const months = [month("2026-09-13", "2026-10-13"), month("2026-10-13", "2026-11-13"), month("2026-11-13", "2026-12-13")];
    expect(plan(months)).toMatchObject({ month: { start: "2026-10-13" }, later: 1 });
    expect(plan(months, { due: "2026-10-28" })).toMatchObject({ month: { start: "2026-10-13" } });
  });
  test("a missing past month is added without touching the next one", () => {
    expect(plan([month("2026-11-01", "2026-12-01")])).toMatchObject({ month: { start: "2026-10-12", end: "2026-11-01" } });
    expect(plan([month("2026-10-28", "2026-12-28")], { due: "2026-12-29" }).problem).toMatch(/hasn't started/);
    expect(plan([month("2026-09-01", "2026-10-01")], { due: "2026-12-10" }).problem).toMatch(/Renew the client/);
  });
  test("only money that is not recorded yet is added", () => {
    const paid = month("2026-10-12", "2026-11-12", { price: 900_000, payments: [{ amount: 200_000, paidOn: "2026-10-12" }] });
    expect(plan([paid], { received: 500_000 })).toMatchObject({ before: 200_000, add: 300_000, price: 900_000, paidOn: now });
    expect(plan([paid], { received: 100_000 })).toMatchObject({ add: 0 });
  });
  test("two rows never use the same client", () => {
    const plans = planTracker([row({}), row({ row: 3, name: "Sample Clinic Two" })], [{ id: "a", name: "Sample Clinic", months: [] }], {}, now);
    expect(plans.map((item) => Boolean(item.problem))).toEqual([false, true]);
  });
});

describe("saving a payment tracker", () => {
  let t: TestDb;
  const now = today();
  beforeEach(async () => {
    await t?.close();
    t = await openTestDb();
    await t.admin.query("update posts set publish_date = $1", [addDays(now, 4)]);
    await t.admin.query("update cycles set start_date = $1, end_date = $2", [addDays(now, -10), addDays(now, 20)]);
    await t.admin.query("delete from payments").catch(() => t.admin.query("truncate payments"));
    await t.admin.query("update cycle_billing set price_paise = null");
  });
  afterAll(() => t?.close());
  const one = async (sql: string, params: unknown[] = []) => (await t.admin.query(sql, params)).rows;
  const known = async (): Promise<KnownClient> => ({ id: t.demo.first.client, name: "Sample Clinic", months: [month(addDays(now, -10), addDays(now, 20), { status: "active" })] });
  const save = (plans: TrackerPlan[], { later = true, who = t.demo.people.hr as string } = {}) => {
    const { rows } = trackerRequest(plans, later, () => randomUUID());
    return t.as(who, "select app.import_tracker($1, $2)", [JSON.stringify(trackerRows({ rows, later })), later]);
  };

  test("an old month is added, and newer months get the fee only when asked", async () => {
    const plans = planTracker([row({ due: addDays(now, -70), received: 400_000, note: "Half" })], [await known()], {}, now);
    expect(plans[0]).toMatchObject({ later: 1, add: 400_000 });
    await save(plans);
    const months = await one("select y.status, y.renewal_decision, b.price_paise::int price, (select sum(amount_paise)::int from payments where cycle_id = y.id) paid from cycles y join cycle_billing b on b.cycle_id = y.id where y.client_id = $1 order by y.start_date", [t.demo.first.client]);
    expect(months).toEqual([
      { status: "completed", renewal_decision: "renew", price: 1_000_000, paid: 400_000 },
      { status: "active", renewal_decision: "pending", price: 1_000_000, paid: null },
    ]);
    expect(await one("select note, paid_on::text from payments")).toEqual([{ note: "From the payment sheet: Half", paid_on: addDays(now, -70) }]);
  });
  test("newer months can stay without a price", async () => {
    await save(planTracker([row({ due: addDays(now, -70) })], [await known()], {}, now), { later: false });
    expect(await one("select count(*)::int n from cycle_billing b join cycles y on y.id = b.cycle_id where y.client_id = $1 and price_paise is null", [t.demo.first.client])).toEqual([{ n: 1 }]);
  });
  test("an out-of-date preview is refused, so money is never counted twice", async () => {
    const plans = planTracker([row({ due: addDays(now, -10), received: 400_000 })], [await known()], {}, now);
    await save(plans);
    await expect(save(plans)).rejects.toThrow("STALE");
    expect(await one("select count(*)::int n from payments")).toEqual([{ n: 1 }]);
  });
  test("a client who left keeps their status when a later month is added", async () => {
    await t.admin.query("update cycles set start_date = $1, end_date = $2, status = 'completed', renewal_decision = 'stop' where client_id = $3", [addDays(now, -200), addDays(now, -170), t.demo.first.client]);
    await t.admin.query("update clients set status = 'inactive' where id = $1", [t.demo.first.client]);
    const client = { ...(await known()), months: [month(addDays(now, -200), addDays(now, -170))] };
    await save(planTracker([row({ due: addDays(now, -80), received: 100_000 })], [client], {}, now));
    expect(await one("select renewal_decision from cycles where client_id = $1 order by start_date", [t.demo.first.client])).toEqual([{ renewal_decision: "renew" }, { renewal_decision: "stop" }]);
    expect(await one("select status from clients where id = $1", [t.demo.first.client])).toEqual([{ status: "inactive" }]);
  });
  test("a new client starts with this month, and one bad row saves nothing", async () => {
    const plans = planTracker([row({ name: "Cedar Cafe", due: addDays(now, -3), received: 1_000_000 })], [await known()], {}, now);
    await save(plans);
    expect(await one("select y.status, c.status client from cycles y join clients c on c.id = y.client_id where c.name = 'Cedar Cafe'")).toEqual([{ status: "active", client: "active" }]);
    const bad = [{ ...plans[0], source: row({ name: "Fern Hill" }) }, plans[0]];
    await expect(save(bad)).rejects.toThrow("CLIENT_EXISTS");
    expect(await one("select count(*)::int n from clients where name = 'Fern Hill'")).toEqual([{ n: 0 }]);
  });
  test("only the owner and HR may save money", async () => {
    const plans = planTracker([row({ due: addDays(now, -10) })], [await known()], {}, now);
    for (const who of [t.demo.people.manager, t.demo.people.creator]) await expect(save(plans, { who })).rejects.toThrow("FORBIDDEN");
  });
});
