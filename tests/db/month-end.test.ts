import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { cycleEnd, spreadSlots, type Package } from "../../src/lib/cycles";
import { addDays, today } from "../../src/lib/dates";
import { payState } from "../../src/lib/payments";
import { runDaily } from "../../src/server/daily";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
});
afterAll(() => t?.close());

const now = today();
const PACK: Package = { post: 4, reel: 2 };
const job = () => runDaily(((sql: string, params?: unknown[]) => t.as(null, sql, params)) as never);
const cycles = (client: string) =>
  t.as(t.demo.people.owner, "select id, start_date::text as start, end_date::text as end, status, renewal_decision as decision from cycles where client_id = $1 order by start_date", [client]);
const posts = (cycle: string) => t.as(t.demo.people.owner, "select id, type, status, topic, publish_date::text as date from posts where cycle_id = $1 order by publish_date, id", [cycle]);
const status = async (client: string) => (await t.as(t.demo.people.owner, "select status, billing_day from clients where id = $1", [client]))[0];

/** A client whose month ends in this many days. */
async function clientEnding(inDays: number, pack = PACK) {
  const start = addDays(now, inDays - 30);
  const [{ id }] = await t.as<{ id: string }>(t.demo.people.owner, "select app.client_create($1, $2, $3, $4, $5, $6) as id", [
    { name: "Month End Demo", platforms: ["instagram"], brand_colors: [] }, pack, start, addDays(now, 40),
    JSON.stringify(spreadSlots(pack, start, addDays(now, 40))), { price_paise: 2_000_000, due_date: addDays(start, 3) },
  ]);
  const end = addDays(now, inDays);
  await t.admin.query("update posts set publish_date = $2 where client_id = $1", [id, start]);
  await t.admin.query("update cycles set end_date = $2 where client_id = $1", [id, end]);
  await t.admin.query("update clients set billing_day = $2 where id = $1", [id, Number(end.slice(8))]);
  return { id, end };
}
type Renew = { start?: string; end?: string; pack?: Package; price?: number | null; by?: string };
async function renew(client: string, start: string, o: Renew = {}) {
  const from = o.start ?? start;
  const to = o.end ?? cycleEnd(from);
  const pack = o.pack ?? PACK;
  return t.as(o.by ?? t.demo.people.owner, "select app.client_renew($1, $2, $3, $4, $5, $6, $7) as id", [
    client, from, to, pack, o.price === undefined ? 2_000_000 : o.price, from, JSON.stringify(spreadSlots(pack, from, to, now)),
  ]);
}
const end = (client: string, decision: string, confirm = false, by = t.demo.people.owner) =>
  t.as(by, "select app.client_end($1, $2, $3)", [client, decision, confirm]);
const charges = (client: string) =>
  t.as(t.demo.people.hr, "select b.* from cycle_billing b join cycles c on c.id = b.cycle_id where c.client_id = $1 order by c.start_date", [client]);

describe("payment status", () => {
  const charge = { price: 2_000_000, discount: 0, received: 1_000_000, dueDate: "2026-12-12" };
  test("part paid before the due date, overdue after it, with the same balance", () => {
    expect(payState(charge, "2026-12-11")).toEqual({ status: "part", balance: 1_000_000 });
    expect(payState(charge, "2026-12-12")).toEqual({ status: "part", balance: 1_000_000 });
    expect(payState(charge, "2026-12-13")).toEqual({ status: "overdue", balance: 1_000_000 });
  });
  test("no price is never paid; discounts count; extra shows as credit", () => {
    expect(payState({ ...charge, price: null }, "2027-01-01").status).toBe("unset");
    expect(payState({ ...charge, discount: 1_000_000 }, "2027-01-01")).toEqual({ status: "paid", balance: 0 });
    expect(payState({ ...charge, received: 2_500_000 }, "2027-01-01")).toEqual({ status: "paid", balance: -500_000 });
    expect(payState({ ...charge, received: 0 }, "2026-12-01").status).toBe("due");
  });
});

describe("payments", () => {
  const add = (by: string, id = randomUUID(), cycle = t.demo.first.cycle, on = "2026-12-20") =>
    t.as(by, "select app.payment_add($1, $2, 500000, $3, 'cash', null, 'Demo')", [id, cycle, on]);
  const list = () => t.as(t.demo.people.hr, "select * from payments where cycle_id = $1 order by created_at", [t.demo.first.cycle]);

  test("owner and HR can add; sending twice records it once; the future is refused", async () => {
    const { manager, creator, hr } = t.demo.people;
    for (const who of [manager, creator]) await expect(add(who)).rejects.toThrow("FORBIDDEN");
    const id = randomUUID();
    await add(hr, id);
    await add(hr, id);
    await expect(add(hr, randomUUID(), t.demo.first.cycle, addDays(now, 1))).rejects.toThrow("FUTURE_PAYMENT");
    await expect(add(hr, randomUUID(), randomUUID())).rejects.toThrow("NOT_FOUND");
    expect(await list()).toHaveLength(2);
  });

  test("only the owner edits or voids, and a voided payment stays in history", async () => {
    const { owner, hr } = t.demo.people;
    const id = t.demo.first.payment;
    const drop = (who: string) => t.as(who, "select app.payment_void($1, 'Entered twice')", [id]);
    const [{ seen }] = await t.as(owner, "select updated_at::text as seen from payments where id = $1", [id]);
    const edit = (who: string) => t.as(who, "select app.payment_update($1, 900000, '2026-12-12', 'bank', 'TX1', null, $2)", [id, seen]);
    await expect(edit(hr)).rejects.toThrow("FORBIDDEN");
    await expect(drop(hr)).rejects.toThrow("FORBIDDEN");
    await edit(owner);
    await expect(edit(owner)).rejects.toThrow("STALE");
    await drop(owner);
    await expect(drop(owner)).rejects.toThrow("STALE");
    const [payment] = await list();
    expect(payment).toMatchObject({ void_reason: "Entered twice", voided_by: owner, method: "bank" });
    const log = (who: string) => t.as(who, "select action from activity_log where entity_id = $1 and action <> 'demo' order by created_at", [id]);
    expect((await log(hr)).map((row) => row.action)).toEqual(["payment_updated", "payment_voided"]);
    expect(await log(t.demo.people.manager)).toEqual([]);
  });

  test("a discount changes one month and cannot be more than the price", async () => {
    const { hr, manager } = t.demo.people;
    const set = (who: string, discount: number) =>
      t.as(who, "select app.cycle_set_charge($1, 2000000, $2, '2026-12-15')", [t.demo.first.cycle, discount]);
    await expect(set(manager, 1)).rejects.toThrow("FORBIDDEN");
    await expect(set(hr, 2_000_001)).rejects.toThrow("PRICE_BELOW_DISCOUNT");
    await set(hr, 500_000);
    expect((await charges(t.demo.first.client))[0]).toMatchObject({ discount_paise: "500000" });
  });
});

describe("month end", () => {
  test("running the job twice prepares one draft, with slots and no charge", async () => {
    const { id, end: last } = await clientEnding(7);
    await job();
    await job();
    const all = await cycles(id);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ start: last, end: cycleEnd(last), status: "draft" });
    expect(await posts(all[1].id)).toHaveLength(6);
    expect(await charges(id)).toHaveLength(1);
    const [log] = await t.as(t.demo.people.manager, "select actor_label from activity_log where action = 'month_prepared' and client_id = $1", [id]);
    expect(log.actor_label).toBe("Automatic");
  });

  test("eight days before the end there is no draft yet", async () => {
    const { id } = await clientEnding(8);
    await job();
    expect(await cycles(id)).toHaveLength(1);
  });

  test("with no decision the month closes, the draft waits and nothing is charged", async () => {
    const { id } = await clientEnding(0);
    await job();
    expect((await cycles(id)).map((c) => c.status)).toEqual(["completed", "draft"]);
    expect(await charges(id)).toHaveLength(1);
    await expect(t.as(t.demo.people.hr, "select app.payment_add($1, $2, 100, $3, 'upi', null, null)", [randomUUID(), (await cycles(id))[1].id, now]))
      .rejects.toThrow("NOT_RENEWED");
    // Renewing late starts the month at once.
    await renew(id, now);
    expect((await cycles(id)).map((c) => c.status)).toEqual(["completed", "active"]);
    expect(await charges(id)).toHaveLength(2);
  });

  test("a renewed month starts by itself on its first day", async () => {
    const { id, end: last } = await clientEnding(3);
    await job();
    await expect(renew(id, last, { by: t.demo.people.hr })).rejects.toThrow("FORBIDDEN");
    await expect(renew(id, addDays(last, -1))).rejects.toThrow("CYCLE_OVERLAP");
    await renew(id, last);
    expect((await cycles(id)).map((c) => c.status)).toEqual(["active", "draft"]);
    await t.admin.query("update cycles set end_date = $2 where client_id = $1 and status = 'active'", [id, now]);
    await t.admin.query("update cycles set start_date = $2 where client_id = $1 and status = 'draft'", [id, now]);
    await job();
    await job();
    const all = await cycles(id);
    expect(all.map((c) => c.status)).toEqual(["completed", "active"]);
    expect(all[1].decision).toBe("pending");
  });

  test("renewing with changes keeps started work and fits the rest", async () => {
    const { id, end: last } = await clientEnding(3);
    await job();
    const draft = (await cycles(id))[1].id;
    const [first] = await posts(draft);
    await t.as(t.demo.people.manager, "select app.post_update($1, '{\"topic\":\"Keep me\"}', null, false)", [first.id]);
    const pack = { post: 6, carousel: 1 };
    const start = addDays(last, 10);
    await renew(id, last, { start, end: addDays(start, 30), pack, price: null });
    const after = await posts(draft);
    expect(after.find((post) => post.id === first.id)).toMatchObject({ topic: "Keep me" });
    expect(after.every((post) => post.date >= start && post.date < addDays(start, 30))).toBe(true);
    const count = (type: string) => after.filter((post) => post.type === type).length;
    expect([count("post"), count("reel"), count("carousel")]).toEqual(first.type === "reel" ? [6, 1, 1] : [6, 0, 1]);
    expect(await status(id)).toEqual({ status: "active", billing_day: Number(start.slice(8)) });
    expect((await charges(id))[1].price_paise).toBeNull();
  });

  test("a package change reaches the prepared month", async () => {
    const { id, end: last } = await clientEnding(3);
    await job();
    const { manager } = t.demo.people;
    const set = (slots: object[] | null) => t.as(manager, "select app.client_set_package($1, $2, $3)", [id, { post: 9 }, slots && JSON.stringify(slots)]);
    await expect(set(null)).rejects.toThrow("STALE");
    await set(spreadSlots({ post: 9 }, last, cycleEnd(last)));
    expect((await posts((await cycles(id))[1].id)).map((post) => post.type)).toEqual(Array(9).fill("post"));
  });

  test("pausing removes empty slots, asks about started work, and takes effect at the end", async () => {
    const { id } = await clientEnding(2);
    await job();
    const draft = (await cycles(id))[1].id;
    const [first] = await posts(draft);
    await t.as(t.demo.people.manager, "select app.post_update($1, '{\"topic\":\"Started\"}', null, false)", [first.id]);
    await expect(end(id, "pause", false, t.demo.people.manager)).rejects.toThrow("FORBIDDEN");
    await expect(end(id, "pause")).rejects.toThrow("NEXT_MONTH_HAS_WORK");
    await end(id, "pause", true);
    const [only, ...rest] = await cycles(id);
    expect(rest).toEqual([]);
    expect(await status(id)).toMatchObject({ status: "active" });
    expect((await posts(only.id)).find((post) => post.id === first.id)).toMatchObject({ topic: "Started", status: "cancelled" });
    await t.admin.query("update cycles set end_date = $2 where id = $1", [only.id, now]);
    await job();
    expect(await status(id)).toMatchObject({ status: "paused" });
    expect(await cycles(id)).toHaveLength(1);
    // Coming back on another day makes that the billing day.
    const back = addDays(now, 4);
    await renew(id, back);
    expect(await status(id)).toEqual({ status: "active", billing_day: Number(back.slice(8)) });
    expect((await cycles(id)).map((c) => c.status)).toEqual(["completed", "draft"]);
  });

  test("stopping keeps history, and money already taken for the next month blocks it", async () => {
    const { id, end: last } = await clientEnding(2);
    await job();
    await renew(id, last);
    const next = (await cycles(id))[1].id;
    const pay = randomUUID();
    await t.as(t.demo.people.hr, "select app.payment_add($1, $2, 100000, $3, 'upi', null, null)", [pay, next, now]);
    expect((await t.as(t.demo.people.hr, "select kind from payments where id = $1", [pay]))[0].kind).toBe("advance");
    await expect(end(id, "stop")).rejects.toThrow("NEXT_MONTH_PAID");
    await t.as(t.demo.people.owner, "select app.payment_void($1, 'Returned')", [pay]);
    await end(id, "stop");
    expect(await charges(id)).toHaveLength(1);
    expect(await t.as(t.demo.people.hr, "select void_reason from payments where id = $1", [pay])).toEqual([{ void_reason: "Returned" }]);
    await t.admin.query("update cycles set end_date = $2 where client_id = $1", [id, now]);
    await job();
    expect(await status(id)).toMatchObject({ status: "inactive" });
  });
});
