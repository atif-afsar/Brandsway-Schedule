import { trackerRows, trackerSchema } from "@/lib/tracker";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(trackerSchema, async ({ input, member }) => {
  const [row] = await asMember(member.id, (db) =>
    db<{ count: number }>("select app.import_tracker($1, $2) as count", [JSON.stringify(trackerRows(input)), input.later]),
  );
  return row;
});
