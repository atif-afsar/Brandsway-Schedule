import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { hashToken, newToken } from "../../src/server/passwords";
import { openTestDb, type TestDb } from "./setup";

let t: TestDb;
beforeEach(async () => {
  await t?.close();
  t = await openTestDb();
});
afterAll(() => t?.close());

const invite = (by: string, email: string, roles = "{creator}", hash = newToken().hash) =>
  t.as<{ id: string }>(by, "select app.team_invite('New Person', $1, null, null, $2, $3) as id", [email, roles, hash]);
const update = (by: string, id: string, roles: string) =>
  t.as(by, "select app.team_update($1, 'Kabir Rao', 'kabir@example.com', null, null, $2)", [id, roles]);

describe("team", () => {
  test("only an owner can see or change the team", async () => {
    const { manager, hr, creator, former } = t.demo.people;
    for (const person of [manager, hr, creator, former, null]) {
      const as = person as string;
      await expect(t.as(as, "select * from app.team_list()")).rejects.toThrow("FORBIDDEN");
      await expect(invite(as, "x@example.com")).rejects.toThrow("FORBIDDEN");
      await expect(update(as, manager, "{owner}")).rejects.toThrow("FORBIDDEN");
      await expect(t.as(as, "select app.team_new_link($1, $2)", [creator, newToken().hash])).rejects.toThrow("FORBIDDEN");
      await expect(t.as(as, "select app.team_set_active($1, false)", [creator])).rejects.toThrow("FORBIDDEN");
    }
  });

  test("an invited person sets a password once and is signed in", async () => {
    const link = newToken();
    const [{ id }] = await invite(t.demo.people.owner, "new@example.com", "{manager,creator}", link.hash);
    const session = newToken();
    const use = () => t.as(null, "select app.link_use($1, 'hash', $2)", [link.hash, session.hash]);
    await use();
    const [member] = await t.as(null, "select id, roles::text[] from app.session_member($1)", [hashToken(session.token)]);
    expect(member).toEqual({ id, roles: ["manager", "creator"] });
    await expect(use()).rejects.toThrow("LINK_EXPIRED");
  });

  test("expired links do not work, and a new link replaces the old one", async () => {
    const [old, fresh] = [newToken(), newToken()];
    const [{ id }] = await invite(t.demo.people.owner, "new@example.com", "{creator}", old.hash);
    await t.as(t.demo.people.owner, "select app.team_new_link($1, $2)", [id, fresh.hash]);
    expect(await t.as(null, "select * from app.link_info($1)", [old.hash])).toEqual([]);
    expect(await t.as(null, "select * from app.link_info($1)", [fresh.hash])).toHaveLength(1);
    await t.admin.query("update account_tokens set expires_at = now() - interval '1 second'");
    await expect(t.as(null, "select app.link_use($1, 'h', $2)", [fresh.hash, newToken().hash])).rejects.toThrow("LINK_EXPIRED");
  });

  test("an email can only be used once", async () => {
    await expect(invite(t.demo.people.owner, "manager@example.com")).rejects.toThrow("EMAIL_TAKEN");
    await expect(
      t.as(t.demo.people.owner, "select app.team_update($1, 'Dev', 'hr@example.com', null, null, '{creator}')", [
        t.demo.people.creator,
      ]),
    ).rejects.toThrow("EMAIL_TAKEN");
  });

  test("a role is required", async () => {
    await expect(invite(t.demo.people.owner, "x@example.com", "{}")).rejects.toThrow("ROLE_REQUIRED");
  });

  test("the last owner cannot be removed", async () => {
    const { owner, manager } = t.demo.people;
    await expect(update(owner, owner, "{hr}")).rejects.toThrow("LAST_OWNER");
    await expect(t.as(owner, "select app.team_set_active($1, false)", [owner])).rejects.toThrow("CANNOT_DEACTIVATE_SELF");
    await update(owner, manager, "{owner}");
    await update(owner, owner, "{hr}").catch((error) => expect(error.message).toBe("EMAIL_TAKEN"));
    await t.as(owner, "select app.team_update($1, 'Kabir Rao', 'owner@example.com', null, null, '{hr}')", [owner]);
    await expect(t.as(owner, "select * from app.team_list()")).rejects.toThrow("FORBIDDEN");
  });

  test("deactivating someone ends their access at once and keeps their work", async () => {
    const { owner, creator } = t.demo.people;
    const session = newToken();
    await t.as(null, "select app.session_start($1, $2)", [creator, session.hash]);
    expect(await t.as(creator, "select id from posts")).toHaveLength(1);
    await t.as(owner, "select app.team_set_active($1, false)", [creator]);
    expect(await t.as(null, "select * from app.session_member($1)", [session.hash])).toEqual([]);
    expect(await t.as(creator, "select id from posts")).toEqual([]);
    expect(await t.as(null, "select * from app.login_lookup('creator@example.com', 'ip')")).toEqual([]);
    const kept = await t.admin.query("select 1 from posts where assignee_id = $1", [creator]);
    expect(kept.rowCount).toBe(1);
  });

  test("changes are recorded with who, old and new values", async () => {
    const { owner, manager } = t.demo.people;
    await update(owner, manager, "{manager,hr}");
    const [entry] = await t.as(owner, "select * from activity_log where entity_type = 'member'");
    expect(entry).toMatchObject({ actor_id: owner, actor_label: "Kabir Rao", action: "member_updated" });
    expect(entry.old_value.roles).toEqual(["manager"]);
    expect(entry.new_value.roles).toEqual(["hr", "manager"]);
    expect(await t.as(manager, "select 1 from activity_log where entity_type = 'member'")).toEqual([]);
  });
});

describe("login", () => {
  test("too many wrong passwords pause that person, not everyone", async () => {
    const lookup = (email: string, ip: string) => t.as(null, "select * from app.login_lookup($1, $2)", [email, ip]);
    for (let i = 0; i < 5; i++) await t.as(null, "select app.login_failed('hr@example.com', '1.1.1.1')");
    await expect(lookup("hr@example.com", "1.1.1.1")).rejects.toThrow("TOO_MANY_ATTEMPTS");
    expect(await lookup("hr@example.com", "2.2.2.2")).toHaveLength(1);
    expect(await lookup("owner@example.com", "1.1.1.1")).toHaveLength(1);
  });

  test("changing a password signs out other devices", async () => {
    const [here, elsewhere] = [newToken(), newToken()];
    const { hr } = t.demo.people;
    for (const s of [here, elsewhere]) await t.as(null, "select app.session_start($1, $2)", [hr, s.hash]);
    await t.as(hr, "select app.password_change('new-hash', $1)", [here.hash]);
    expect(await t.as(null, "select id from app.session_member($1)", [here.hash])).toHaveLength(1);
    expect(await t.as(null, "select id from app.session_member($1)", [elsewhere.hash])).toEqual([]);
  });
});
