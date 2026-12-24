import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { cycleEnd, spreadSlots, type Package } from "../../src/lib/cycles";
import { addDays, today } from "../../src/lib/dates";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
});
afterAll(() => t?.close());

const PACK: Package = { post: 8, reel: 4, carousel: 1 };
const profile = (name: string) => ({ name, platforms: ["instagram"], brand_colors: [] });
const start = today();
type Options = { name?: string; billing?: object | null; start?: string; end?: string; slots?: object[]; pack?: Package };

async function create(by: string, o: Options = {}) {
  const from = o.start ?? start;
  const to = o.end ?? cycleEnd(from);
  const [{ id }] = await t.as<{ id: string }>(by, "select app.client_create($1, $2, $3, $4, $5, $6) as id", [
    profile(o.name ?? "New Demo Client"),
    o.pack ?? PACK,
    from,
    to,
    JSON.stringify(o.slots ?? spreadSlots(o.pack ?? PACK, from, to)),
    o.billing ?? null,
  ]);
  return id;
}

describe("adding a client", () => {
  test("creates the cycle, a copy of the package and exactly 13 slots", async () => {
    const id = await create(t.demo.people.manager);
    const [cycle] = await t.as(t.demo.people.manager, "select * from cycles where client_id = $1", [id]);
    expect(cycle).toMatchObject({ status: "active" });
    const posts = await t.as(t.demo.people.manager, "select type, status, platforms from posts where cycle_id = $1", [cycle.id]);
    expect(posts).toHaveLength(13);
    expect(posts.filter((p) => p.type === "reel")).toHaveLength(4);
    expect(posts.every((p) => p.status === "idea" && p.platforms[0] === "instagram")).toBe(true);
    const items = await t.as(t.demo.people.manager, "select post_type, quantity from cycle_items where cycle_id = $1 order by 1", [cycle.id]);
    expect(items).toEqual([
      { post_type: "post", quantity: 8 },
      { post_type: "reel", quantity: 4 },
      { post_type: "carousel", quantity: 1 },
    ]);
  });

  test("creators cannot add or change clients", async () => {
    const { creator } = t.demo.people;
    await expect(create(creator)).rejects.toThrow("FORBIDDEN");
    await expect(t.as(creator, "select app.client_set_package($1, '{\"post\":1}')", [t.demo.first.client])).rejects.toThrow("FORBIDDEN");
    await expect(t.as(creator, "select app.client_update($1, $2, 'now')", [t.demo.first.client, profile("X")])).rejects.toThrow("FORBIDDEN");
    await expect(t.as(creator, "select app.client_set_logo($1, 'x')", [t.demo.first.client])).rejects.toThrow("FORBIDDEN");
  });

  test("a manager cannot send a price, and the owner then sees none set", async () => {
    const billing = { price_paise: 2_000_000, due_date: start };
    await expect(create(t.demo.people.manager, { billing })).rejects.toThrow("FORBIDDEN");
    const id = await create(t.demo.people.manager);
    const sql = "select b.price_paise from cycle_billing b join cycles c on c.id = b.cycle_id where c.client_id = $1";
    expect(await t.as(t.demo.people.owner, sql, [id])).toEqual([{ price_paise: null }]);
    expect(await t.as(t.demo.people.manager, sql, [id])).toEqual([]);
  });

  test("HR can add price and advance together, hidden from managers", async () => {
    const id = await create(t.demo.people.hr, {
      billing: {
        price_paise: 2_000_000,
        due_date: addDays(start, 5),
        advance: { amount_paise: 1_000_000, paid_on: start, method: "upi" },
      },
    });
    const [pay] = await t.as(t.demo.people.hr, "select p.* from payments p join cycles c on c.id = p.cycle_id where c.client_id = $1", [id]);
    expect(pay).toMatchObject({ kind: "advance", method: "upi", recorded_by: t.demo.people.hr });
    const [billing] = await t.as(t.demo.people.owner, "select default_due_days from client_billing where client_id = $1", [id]);
    expect(billing.default_due_days).toBe(5);
    const seen = async (who: string) =>
      (await t.as(who, "select action from activity_log where client_id = $1 order by action", [id])).map((r) => r.action);
    expect(await seen(t.demo.people.owner)).toEqual(["client_created", "payment_added", "price_set"]);
    expect(await seen(t.demo.people.manager)).toEqual(["client_created"]);
  });

  test("nothing is saved when any part is wrong", async () => {
    const { owner } = t.demo.people;
    const count = async () => (await t.as(owner, "select count(*)::int as n from clients"))[0].n;
    const before = await count();
    await expect(create(owner, { name: " sample clinic " })).rejects.toThrow("CLIENT_EXISTS");
    await expect(create(owner, { slots: [{ type: "post", date: start }] })).rejects.toThrow("SLOTS_MISMATCH");
    await expect(create(owner, { pack: { post: 1 }, slots: [{ type: "post", date: cycleEnd(start) }] })).rejects.toThrow("SLOTS_MISMATCH");
    await expect(create(owner, { pack: {}, slots: [] })).rejects.toThrow("PACKAGE_REQUIRED");
    await expect(create(owner, { start: "2026-01-12" })).rejects.toThrow("CYCLE_ENDED");
    expect(await count()).toBe(before);
  });
});

describe("changing a client", () => {
  test("a package change leaves existing cycles alone", async () => {
    const { manager } = t.demo.people;
    const { client, cycle } = t.demo.first;
    await t.as(manager, "select app.client_set_package($1, $2)", [client, { reel: 6 }]);
    expect(await t.as(manager, "select post_type, quantity from package_items where client_id = $1", [client])).toEqual([
      { post_type: "reel", quantity: 6 },
    ]);
    expect(await t.as(manager, "select post_type, quantity from cycle_items where cycle_id = $1", [cycle])).toEqual([
      { post_type: "post", quantity: 8 },
    ]);
  });

  test("a second person saving over newer changes is stopped", async () => {
    const { manager, hr } = t.demo.people;
    const { client } = t.demo.first;
    const [{ seen }] = await t.as(manager, "select updated_at::text as seen from clients where id = $1", [client]);
    const save = (who: string, name: string) => t.as(who, "select app.client_update($1, $2, $3)", [client, profile(name), seen]);
    await save(manager, "Renamed Clinic");
    await expect(save(hr, "Other Name")).rejects.toThrow("STALE");
    const [entry] = await t.as(manager, "select old_value, new_value from activity_log where action = 'client_updated'");
    expect(entry.old_value.name).toBe("Sample Clinic");
    expect(entry.new_value.name).toBe("Renamed Clinic");
    expect(entry.new_value).not.toHaveProperty("platforms");
  });

  test("only owner and HR can set the price", async () => {
    const { manager, hr } = t.demo.people;
    const { client, cycle } = t.demo.first;
    const set = (who: string, due = "2026-12-20") => t.as(who, "select app.client_set_price($1, 2500000, $2)", [client, due]);
    await expect(set(manager)).rejects.toThrow("FORBIDDEN");
    await expect(set(hr, "2026-12-01")).rejects.toThrow("BAD_DUE_DATE");
    await set(hr);
    expect(await t.as(hr, "select price_paise::int, due_date::text from cycle_billing where cycle_id = $1", [cycle])).toEqual([
      { price_paise: 2_500_000, due_date: "2026-12-20" },
    ]);
  });

  test("HR gets post counts but not posts; creators only for their clients", async () => {
    const sql = "select sum(posts)::int as n from app.cycle_counts()";
    expect(await t.as(t.demo.people.hr, sql)).toEqual([{ n: 2 }]);
    expect(await t.as(t.demo.people.creator, sql)).toEqual([{ n: 1 }]);
    expect(await t.as(t.demo.people.former, sql)).toEqual([{ n: null }]);
  });
});
