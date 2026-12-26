import { chargeSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(chargeSchema, async ({ input: { price, discount, dueDate, advance }, member, id }) => {
  // One transaction: the price and the advance are both saved, or neither is.
  await asMember(member.id, async (db) => {
    await db("select app.cycle_set_charge($1, $2, $3, $4)", [id, price, discount, dueDate]);
    if (advance) await db("select app.payment_add($1, $2, $3, $4, $5, null, null)", [advance.id, id, advance.amount, advance.paidOn, advance.method]);
  });
});
