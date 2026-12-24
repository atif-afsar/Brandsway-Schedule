import { voidSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(voidSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.payment_void($1, $2)", [id, input.reason]));
});
