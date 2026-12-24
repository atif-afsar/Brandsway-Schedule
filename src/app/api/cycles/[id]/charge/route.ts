import { chargeSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(chargeSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.cycle_set_charge($1, $2, $3, $4)", [id, input.price, input.discount, input.dueDate]));
});
