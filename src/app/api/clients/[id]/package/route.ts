import { packageSchema } from "@/lib/clients";
import { spreadSlots } from "@/lib/cycles";
import { today } from "@/lib/dates";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(packageSchema, async ({ input, member, id }) => {
  await asMember(member.id, async (db) => {
    // The next month may already be prepared, and has to match the new package.
    const [next] = await db<{ start_date: string; end_date: string }>(
      "select start_date, end_date from cycles where client_id = $1 and status = 'draft'",
      [id],
    );
    const slots = next && JSON.stringify(spreadSlots(input, next.start_date, next.end_date, today()));
    await db("select app.client_set_package($1, $2, $3)", [id, input, slots ?? null]);
  });
});
