import { randomBytes } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { ApprovalItem, ApprovalView } from "../../src/lib/approvals";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
  await force(t.demo.first.post, "internal_review");
});
afterAll(() => t?.close());

const force = (post: string, status: string) =>
  t.admin.query("update posts set status = $2, status_changed_at = now() where id = $1", [post, status]);
async function send(posts: string[], who = t.demo.people.manager) {
  const token = randomBytes(32);
  const [{ id }] = await t.as<{ id: string }>(who, "select app.approval_create($1, $2) as id", [posts, token]);
  return { token, id };
}
const sent = async (link: string) =>
  (await t.as<{ changed: number }>(t.demo.people.manager, "select app.approval_sent($1) as changed", [link]))[0].changed;
const view = async (token: Buffer) => (await t.as<{ v: ApprovalView }>(null, "select app.approval_view($1) as v", [token]))[0].v;
const item = async (token: Buffer): Promise<ApprovalItem> => {
  const page = await view(token);
  if (page.state !== "open") throw new Error(page.state);
  return page.posts[0];
};
const answer = (token: Buffer, post: string, decision: string, comment: string | null = null, name = "Rohan") =>
  t.as(null, "select app.approval_answer($1, $2, $3, $4, $5)", [token, post, decision, name, comment]);
const status = async (post: string) => (await t.admin.query("select status from posts where id = $1", [post])).rows[0].status;
const caption = (post: string, words: string) =>
  t.as(t.demo.people.manager, "select app.post_update($1, $2, null, true)", [post, { caption: words }]);

describe("approval links", () => {
  test("opening a link changes nothing, and approving updates the post and its history", async () => {
    const { post } = t.demo.first;
    const { token, id } = await send([post]);
    expect(await status(post)).toBe("internal_review");
    expect(await sent(id)).toBe(0);
    expect(await status(post)).toBe("sent_to_client");
    for (let visit = 0; visit < 3; visit++) expect((await item(token)).state).toBe("open");
    expect(await status(post)).toBe("sent_to_client");
    await answer(token, post, "approved");
    expect(await status(post)).toBe("approved");
    expect(await item(token)).toMatchObject({ state: "approved", who: "Rohan" });
    const [last] = await t.as(t.demo.people.manager, "select * from activity_log where entity_id = $1 order by created_at desc limit 1", [post]);
    expect(last).toMatchObject({ actor_id: null, actor_label: "Rohan (client)", old_value: { status: "sent_to_client" }, new_value: { status: "approved" } });
  });

  test("the page holds only its own posts, and no private details", async () => {
    const { post } = t.demo.first;
    const { token } = await send([post]);
    const page = JSON.stringify(await view(token));
    expect(page).toContain("Sample Clinic");
    expect(page).not.toMatch(/Example Bakery|Internal demo note|Dev Nair|2000000|1000000|price|assignee|90000/);
    await expect(answer(token, t.demo.second.post, "approved")).rejects.toThrow("APPROVAL_ENDED");
    expect((await t.as(null, "select app.approval_preview($1, $2) as p", [token, t.demo.second.post]))[0]?.p ?? null).toBeNull();
  });

  test("changes need a comment and a name, and the team sees the comment", async () => {
    const { post } = t.demo.first;
    const { token } = await send([post]);
    await expect(answer(token, post, "changes_needed", "  ")).rejects.toThrow("COMMENT_REQUIRED");
    await expect(answer(token, post, "approved", null, " ")).rejects.toThrow("CHECK_FIELDS");
    await expect(answer(token, post, "pending")).rejects.toThrow("CHECK_FIELDS");
    // An answer before "Yes, sent" still counts: it proves the message arrived.
    await answer(token, post, "changes_needed", "Use our new logo");
    expect(await status(post)).toBe("changes_needed");
    const comments = await t.as(t.demo.people.creator, "select body, client_name, is_internal from post_comments where client_name is not null");
    expect(comments).toEqual([{ body: "Use our new logo", client_name: "Rohan", is_internal: false }]);
  });

  test("expired, revoked, unknown, answered and outdated links each say so, and refuse answers", async () => {
    const { post } = t.demo.first;
    const { manager } = t.demo.people;
    expect(await view(randomBytes(32))).toEqual({ state: "unknown" });
    await expect(answer(randomBytes(32), post, "approved")).rejects.toThrow("APPROVAL_ENDED");

    const old = await send([post]);
    await t.admin.query("update approval_links set expires_at = now() - interval '1 minute' where id = $1", [old.id]);
    expect(await view(old.token)).toEqual({ state: "expired", agency: "Demo Agency" });
    await expect(answer(old.token, post, "approved")).rejects.toThrow("APPROVAL_ENDED");

    const off = await send([post]);
    await t.as(manager, "select app.approval_revoke($1)", [off.id]);
    expect(await view(off.token)).toEqual({ state: "revoked", agency: "Demo Agency" });
    await expect(answer(off.token, post, "approved")).rejects.toThrow("APPROVAL_ENDED");

    // An edit after sending returns the post for a check, and the old link stops accepting answers.
    const first = await send([post]);
    await sent(first.id);
    await caption(post, "A better caption");
    expect(await status(post)).toBe("internal_review");
    expect(await item(first.token)).toMatchObject({ state: "outdated", caption: "Demo caption" });
    await expect(answer(first.token, post, "approved")).rejects.toThrow("OUTDATED");

    const second = await send([post]);
    const again = await send([post]);
    expect((await item(second.token)).caption).toBe("A better caption");
    await answer(second.token, post, "approved");
    await expect(answer(second.token, post, "changes_needed", "Wait")).rejects.toThrow("ALREADY_ANSWERED");
    expect((await item(again.token)).state).toBe("approved");
    await expect(answer(again.token, post, "changes_needed", "Wait")).rejects.toThrow("ALREADY_ANSWERED");
  });

  test("a post that changed before the message went out is not marked as sent", async () => {
    const { post } = t.demo.first;
    const { id } = await send([post]);
    await caption(post, "Changed at the last minute");
    expect(await sent(id)).toBe(1);
    expect(await status(post)).toBe("internal_review");
  });

  test("two answers at the same moment count once", async () => {
    const { post } = t.demo.first;
    const { token } = await send([post]);
    const other = await openSecond();
    const results = await Promise.allSettled([answer(token, post, "approved"), other.answer(token, post)]);
    await other.close();
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  test("only social managers and owners make links, for one client and ready posts", async () => {
    const { people, first, second } = t.demo;
    await expect(send([first.post], people.creator)).rejects.toThrow("FORBIDDEN");
    await expect(send([first.post], people.hr)).rejects.toThrow("FORBIDDEN");
    await expect(send([second.post])).rejects.toThrow("NOT_READY");
    await force(second.post, "internal_review");
    await expect(send([first.post, second.post])).rejects.toThrow("ONE_CLIENT");
    const { id } = await send([first.post]);
    await expect(t.as(people.creator, "select app.approval_revoke($1)", [id])).rejects.toThrow("FORBIDDEN");
    await expect(t.as(people.manager, "select token_hash from approval_links")).rejects.toThrow("permission denied");
  });
});

async function openSecond() {
  const { Client } = await import("pg");
  const { testUrl } = await import("./setup");
  const db = new Client({ connectionString: testUrl("DATABASE_URL") });
  await db.connect();
  return {
    answer: (token: Buffer, post: string) => db.query("select app.approval_answer($1, $2, 'changes_needed', 'Asha', 'Other colour')", [token, post]),
    close: () => db.end(),
  };
}
