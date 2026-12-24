import { priceSchema } from "@/lib/clients";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(priceSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.client_set_price($1, $2, $3)", [id, input.price, input.dueDate]));
});
