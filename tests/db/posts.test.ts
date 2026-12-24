import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { POST_STATUSES } from "../../src/lib/status";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
});
afterAll(() => t?.close());

const move = (who: string, post: string, from: string, to: string, comment: string | null = null, url: string | null = null) =>
  t.as(who, "select app.post_set_status($1, $2, $3, $4, $5)", [post, from, to, comment, url]);
const edit = (who: string, post: string, change: object, seen: string | null = null, confirm = false) =>
  t.as(who, "select app.post_update($1, $2, $3, $4)", [post, change, seen, confirm]);
const creative = (who: string, post: string, change: object, confirm = false) =>
  t.as<{ unused: string | null }>(who, "select app.post_set_creative($1, $2, $3) as unused", [post, change, confirm]);
const read = async (post: string) => (await t.admin.query("select * from posts where id = $1", [post])).rows[0];
const force = (post: string, status: string) =>
  t.admin.query("update posts set status = $2, status_changed_at = now() where id = $1", [post, status]);

describe("workflow", () => {
  test("a post goes from idea to posted, with every step recorded", async () => {
    const { manager, creator } = t.demo.people;
    const { post } = t.demo.first;
    await move(creator, post, "idea", "in_progress");
    await move(creator, post, "in_progress", "internal_review");
    await move(manager, post, "internal_review", "changes_needed", "Bigger logo please");
    await move(creator, post, "changes_needed", "in_progress");
    await move(creator, post, "in_progress", "internal_review");
    await move(manager, post, "internal_review", "sent_to_client");
    await move(manager, post, "sent_to_client", "approved");
    await move(manager, post, "approved", "posted", null, "https://instagram.com/p/demo");
    expect(await read(post)).toMatchObject({ status: "posted", live_url: "https://instagram.com/p/demo" });
    const log = await t.as(
      manager,
      "select actor_id, old_value, new_value, created_at from activity_log where action = 'status_changed' order by created_at",
    );
    expect(log).toHaveLength(8);
    expect(log[2]).toMatchObject({
      actor_id: manager,
      old_value: { status: "internal_review" },
      new_value: { status: "changes_needed", comment: "Bigger logo please" },
    });
    expect(log.some((entry) => entry.new_value.manual)).toBe(false);
  });

  test("creators can make only their three moves, from every status", async () => {
    const { creator } = t.demo.people;
    const { post } = t.demo.first;
    const allowed = ["idea>in_progress", "in_progress>internal_review", "changes_needed>in_progress"];
    for (const from of POST_STATUSES) {
      for (const to of POST_STATUSES) {
        if (from === to) continue;
        await force(post, from);
        const attempt = move(creator, post, from, to, "note");
        if (allowed.includes(`${from}>${to}`)) await attempt;
        else await expect(attempt, `${from}>${to}`).rejects.toThrow("STEP_NOT_ALLOWED");
      }
    }
  });

  test("nobody else can touch a creator's post", async () => {
    const { creator2, hr, former } = t.demo.people;
    const { post } = t.demo.first;
    for (const who of [creator2, hr, former]) {
      await expect(move(who, post, "idea", "in_progress")).rejects.toThrow("NOT_FOUND");
      await expect(edit(who, post, { caption: "x" })).rejects.toThrow("NOT_FOUND");
      await expect(creative(who, post, { asset_url: "https://x.example" })).rejects.toThrow("NOT_FOUND");
      await expect(t.as(who, "select app.post_comment($1, 'hi')", [post])).rejects.toThrow("NOT_FOUND");
    }
  });

  test("changes needed cannot be saved without a comment", async () => {
    const { manager } = t.demo.people;
    const { post } = t.demo.first;
    await force(post, "internal_review");
    await expect(move(manager, post, "internal_review", "changes_needed")).rejects.toThrow("COMMENT_REQUIRED");
    await expect(move(manager, post, "internal_review", "changes_needed", "   ")).rejects.toThrow("COMMENT_REQUIRED");
    expect((await read(post)).status).toBe("internal_review");
  });

  test("a manager's jump is allowed and marked as a manual correction", async () => {
    const { manager } = t.demo.people;
    await move(manager, t.demo.first.post, "idea", "posted");
    const [entry] = await t.as(manager, "select new_value from activity_log where action = 'status_changed'");
    expect(entry.new_value).toEqual({ status: "posted", manual: true });
  });

  test("two people cannot both move the same post", async () => {
    const { manager, creator } = t.demo.people;
    await move(creator, t.demo.first.post, "idea", "in_progress");
    await expect(move(manager, t.demo.first.post, "idea", "cancelled")).rejects.toThrow("STALE");
  });
});

describe("editing", () => {
  test("creators can change the caption and nothing else", async () => {
    const { creator, creator2 } = t.demo.people;
    const { post } = t.demo.first;
    await edit(creator, post, { caption: "New words" });
    expect((await read(post)).caption).toBe("New words");
    for (const change of [{ topic: "x" }, { assignee_id: creator2 }, { publish_date: "2026-12-29" }, { caption: "x", topic: "y" }]) {
      await expect(edit(creator, post, change)).rejects.toThrow("FORBIDDEN");
    }
    await force(post, "posted");
    await expect(edit(creator, post, { caption: "Too late" })).rejects.toThrow("FORBIDDEN");
  });

  test("editing an approved caption warns, then goes back to internal review as a new version", async () => {
    const { creator, manager } = t.demo.people;
    const { post } = t.demo.first;
    await creative(creator, post, { asset_url: "https://drive.example/a" });
    await force(post, "approved");
    await expect(edit(creator, post, { caption: "Changed" })).rejects.toThrow("NEEDS_RECHECK");
    await edit(creator, post, { caption: "Changed" }, null, true);
    expect(await read(post)).toMatchObject({ status: "internal_review", caption: "Changed" });
    const versions = await t.as(manager, "select caption, asset_url from post_versions where post_id = $1 order by version_no", [post]);
    expect(versions.at(-1)).toEqual({ caption: "Changed", asset_url: "https://drive.example/a" });
    expect(versions.at(-2)!.caption).toBe("Demo caption");
  });

  test("changing an approved creative does the same, but other edits do not", async () => {
    const { manager } = t.demo.people;
    const { post } = t.demo.first;
    await force(post, "approved");
    await edit(manager, post, { topic: "Better name", publish_date: "2026-12-30" });
    expect((await read(post)).status).toBe("approved");
    await expect(creative(manager, post, { asset_url: "https://drive.example/b" })).rejects.toThrow("NEEDS_RECHECK");
    await creative(manager, post, { asset_url: "https://drive.example/b" }, true);
    expect((await read(post)).status).toBe("internal_review");
  });

  test("a version stays open while working, and closes after review", async () => {
    const { creator, manager } = t.demo.people;
    const { post } = t.demo.second;
    const { creator2 } = t.demo.people;
    const count = async () => (await t.as(manager, "select 1 from post_versions where post_id = $1", [post])).length;
    await move(creator2, post, "idea", "in_progress");
    const before = await count();
    await creative(creator2, post, { preview_path: "one.webp" });
    const [{ unused }] = await creative(creator2, post, { preview_path: "two.webp" });
    expect(unused).toBe("one.webp");
    await creative(creator2, post, { asset_url: "https://drive.example/c" });
    expect(await count()).toBe(before + 1);
    await move(creator2, post, "in_progress", "internal_review");
    const [later] = await creative(creator2, post, { preview_path: "three.webp" });
    expect(later.unused).toBeNull();
    expect(await count()).toBe(before + 2);
    await expect(creative(creator, post, { preview_path: "x.webp" })).rejects.toThrow("NOT_FOUND");
  });

  test("a new date moves the post to the right month, or is refused", async () => {
    const { manager } = t.demo.people;
    const { post, client, cycle } = t.demo.first;
    await expect(edit(manager, post, { publish_date: "2027-01-12" })).rejects.toThrow("NO_CYCLE_FOR_DATE");
    const next = await t.admin.query(
      "insert into cycles (agency_id, client_id, start_date, end_date) values ($1, $2, '2027-01-12', '2027-02-12') returning id",
      [t.demo.agency, client],
    );
    await edit(manager, post, { publish_date: "2027-01-12" });
    expect((await read(post)).cycle_id).toBe(next.rows[0].id);
    await edit(manager, post, { publish_date: "2027-01-11" });
    expect((await read(post)).cycle_id).toBe(cycle);
  });

  test("saving over someone else's newer change is stopped", async () => {
    const { manager, owner } = t.demo.people;
    const { post } = t.demo.first;
    const [{ seen }] = await t.as(manager, "select updated_at::text as seen from posts where id = $1", [post]);
    await edit(owner, post, { topic: "First" }, seen);
    await expect(edit(manager, post, { topic: "Second" }, seen)).rejects.toThrow("STALE");
  });

  test("posts go only to active people who make content", async () => {
    const { manager, former, hr, both } = t.demo.people;
    const { post } = t.demo.first;
    for (const person of [former, hr]) await expect(edit(manager, post, { assignee_id: person })).rejects.toThrow("CANNOT_ASSIGN");
    await edit(manager, post, { assignee_id: both });
    await edit(manager, post, { assignee_id: null });
    expect((await read(post)).assignee_id).toBeNull();
  });
});

describe("adding and bulk changes", () => {
  test("managers add posts; creators and HR cannot", async () => {
    const { manager, creator, hr } = t.demo.people;
    const add = (who: string, date: string) =>
      t.as(who, "select app.post_create($1, 'reel', $2, 'Extra', null) as id", [t.demo.first.client, date]);
    await expect(add(creator, "2026-12-30")).rejects.toThrow("FORBIDDEN");
    await expect(add(hr, "2026-12-30")).rejects.toThrow("FORBIDDEN");
    await expect(add(manager, "2028-01-01")).rejects.toThrow("NO_CYCLE_FOR_DATE");
    const [{ id }] = await add(manager, "2026-12-30");
    expect(await read(id)).toMatchObject({ cycle_id: t.demo.first.cycle, status: "idea" });
  });

  test("a bulk change saves everything or nothing", async () => {
    const { manager, creator, both } = t.demo.people;
    const ids = [t.demo.first.post, t.demo.second.post];
    const bulk = (who: string, change: object) => t.as(who, "select app.posts_bulk($1, $2)", [ids, change]);
    await expect(bulk(creator, { status: "cancelled" })).rejects.toThrow("FORBIDDEN");
    await bulk(manager, { assignee_id: both });
    expect((await read(ids[1])).assignee_id).toBe(both);
    await t.admin.query("update cycles set end_date = '2026-12-30' where id = $1", [t.demo.second.cycle]);
    await expect(bulk(manager, { publish_date: "2027-01-05" })).rejects.toThrow("NO_CYCLE_FOR_DATE");
    expect((await t.admin.query("select publish_date::text as d from posts where id = $1", [ids[0]])).rows[0].d).toBe("2026-12-28");
    await bulk(manager, { status: "changes_needed", comment: "Use the new logo" });
    const comments = await t.as(manager, "select 1 from post_comments where body = 'Use the new logo'");
    expect(comments).toHaveLength(2);
  });
});

test("open browsers are told that something changed, but not what", async () => {
  const heard: string[] = [];
  t.admin.on("notification", (message) => heard.push(message.payload ?? ""));
  await t.admin.query("listen changes");
  await edit(t.demo.people.manager, t.demo.first.post, { topic: "Secret plan" });
  await t.admin.query("select 1");
  expect(heard).toEqual([t.demo.agency]);
});
