import { editPaymentSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const PATCH = memberRoute(editPaymentSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) =>
    db("select app.payment_update($1, $2, $3, $4, $5, $6, $7)", [
      id, input.amount, input.paidOn, input.method, input.reference, input.note, input.seen,
    ]),
  );
});
