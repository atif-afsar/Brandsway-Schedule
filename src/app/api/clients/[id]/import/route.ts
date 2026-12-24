import { contentImportSchema } from "@/lib/import";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { existingContent } from "@/server/import";

export const GET = memberRoute(undefined, ({ member, id }) => existingContent(member, id));

export const POST = memberRoute(contentImportSchema, async ({ input, member, id }) => {
  const [row] = await asMember(member.id, (db) =>
    db<{ count: number }>("select app.import_content($1, $2, $3) as count", [
      id,
      JSON.stringify(input.months.map((month) => ({ start_date: month.start, end_date: month.end }))),
      JSON.stringify(input.rows.map(({ assigneeId, liveUrl, ...rest }) => ({ ...rest, assignee_id: assigneeId, live_url: liveUrl }))),
    ]),
  );
  return row;
});
