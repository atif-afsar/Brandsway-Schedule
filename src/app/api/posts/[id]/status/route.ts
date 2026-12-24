import { statusSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { postRow } from "@/server/posts";

export const POST = memberRoute(statusSchema, async ({ input, member, id }) =>
  asMember(member.id, async (db) => {
    await db("select app.post_set_status($1, $2, $3, $4, $5)", [id, input.from, input.to, input.comment, input.liveUrl]);
    return { post: await postRow(db, id) };
  }),
);
