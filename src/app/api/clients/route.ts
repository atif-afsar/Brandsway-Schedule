import { newClientSchema } from "@/lib/clients";
import { spreadSlots } from "@/lib/cycles";
import { today } from "@/lib/dates";
import { asMember } from "@/server/db";
import { profileRow } from "@/server/clients";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(newClientSchema, async ({ input, member }) => {
  const { startDate, endDate } = input.dates;
  const { billing } = input;
  const [row] = await asMember(member.id, (db) =>
    db<{ id: string }>("select app.client_create($1, $2, $3, $4, $5, $6) as id", [
      profileRow(input.profile),
      input.package,
      startDate,
      endDate,
      JSON.stringify(spreadSlots(input.package, startDate, endDate, today())),
      billing && {
        price_paise: billing.price,
        due_date: billing.dueDate,
        advance: billing.advance
          ? { amount_paise: billing.advance, paid_on: billing.advanceDate, method: billing.advanceMethod }
          : null,
      },
    ]),
  );
  return { id: row.id };
});
