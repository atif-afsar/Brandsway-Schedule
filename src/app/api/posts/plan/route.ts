import { planSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { changeRow } from "@/server/posts";

/** Fills many empty slots at once. All are saved together or none are. */
export const POST = memberRoute(planSchema, async ({ input, member }) => {
  await asMember(member.id, async (db) => {
    for (const { id, seen, ...change } of [...input.posts].sort((a, b) => a.id.localeCompare(b.id)))
      await db("select app.post_update($1, $2, $3, false)", [id, changeRow(change), seen]);
  });
});
