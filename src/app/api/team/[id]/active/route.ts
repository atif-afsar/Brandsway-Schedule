import { activeSchema } from "@/lib/schemas";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(activeSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.team_set_active($1, $2)", [id, input.active]));
});
