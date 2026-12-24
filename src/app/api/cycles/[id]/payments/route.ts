import { paymentSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(paymentSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) =>
    db("select app.payment_add($1, $2, $3, $4, $5, $6, $7)", [
      input.id, id, input.amount, input.paidOn, input.method, input.reference, input.note,
    ]),
  );
});
