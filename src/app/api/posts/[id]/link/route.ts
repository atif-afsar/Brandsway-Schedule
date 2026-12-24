import { linkSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(linkSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) =>
    db("select app.post_set_creative($1, $2, $3)", [id, { asset_url: input.assetUrl }, input.confirm]),
  );
});
