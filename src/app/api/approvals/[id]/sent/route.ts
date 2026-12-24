import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(undefined, async ({ member, id }) => {
  const [row] = await asMember(member.id, (db) => db<{ changed: number }>("select app.approval_sent($1) as changed", [id]));
  return row;
});
