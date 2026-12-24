import { bulkSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { changeRow } from "@/server/posts";

export const POST = memberRoute(bulkSchema, async ({ input: { ids, change }, member }) => {
  await asMember(member.id, (db) =>
    db("select app.posts_bulk($1, $2)", [ids, "status" in change ? change : changeRow(change)]),
  );
});
