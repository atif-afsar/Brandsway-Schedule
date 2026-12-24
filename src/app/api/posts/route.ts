import { newPostSchema } from "@/lib/posts";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(newPostSchema, async ({ input, member }) => {
  const [row] = await asMember(member.id, (db) =>
    db<{ id: string }>("select app.post_create($1, $2, $3, $4, $5) as id", [
      input.clientId,
      input.type,
      input.date,
      input.topic,
      input.assigneeId,
    ]),
  );
  return row;
});
