import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(undefined, async ({ member, id }) => {
  await asMember(member.id, (db) => db("select app.approval_revoke($1)", [id]));
});
