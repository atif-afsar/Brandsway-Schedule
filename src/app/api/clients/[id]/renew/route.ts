import { spreadSlots } from "@/lib/cycles";
import { today } from "@/lib/dates";
import { renewSchema } from "@/lib/payments";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(renewSchema, async ({ input, member, id }) => {
  const slots = spreadSlots(input.package, input.startDate, input.endDate, today());
  await asMember(member.id, (db) =>
    db("select app.client_renew($1, $2, $3, $4, $5, $6, $7)", [
      id, input.startDate, input.endDate, input.package, input.price, input.dueDate, JSON.stringify(slots),
    ]),
  );
});
