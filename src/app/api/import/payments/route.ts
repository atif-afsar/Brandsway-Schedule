import { today } from "@/lib/dates";
import { paymentImportSchema, paymentRows } from "@/lib/import";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(paymentImportSchema, async ({ input, member }) => {
  const [row] = await asMember(member.id, (db) =>
    db<{ count: number }>("select app.import_payments($1) as count", [JSON.stringify(paymentRows(input, today()))]),
  );
  return row;
});
