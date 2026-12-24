import { endSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(endSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.client_end($1, $2, $3)", [id, input.decision, input.confirm]));
});
