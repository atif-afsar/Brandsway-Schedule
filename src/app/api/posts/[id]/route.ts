import { editPostSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { Fail, memberRoute } from "@/server/http";
import { changeRow, getPost, postRow } from "@/server/posts";

export const GET = memberRoute(undefined, async ({ member, id }) => {
  const post = await getPost(member, id);
  if (!post) throw new Fail("NOT_FOUND");
  return { post };
});

export const PATCH = memberRoute(editPostSchema, async ({ input, member, id }) =>
  asMember(member.id, async (db) => {
    await db("select app.post_update($1, $2, $3, $4)", [id, changeRow(input.change), input.seen, input.confirm]);
    return { post: await postRow(db, id) };
  }),
);
