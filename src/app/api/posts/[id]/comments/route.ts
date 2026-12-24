import { commentSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(commentSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.post_comment($1, $2)", [id, input.body]));
});
