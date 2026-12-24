import { z } from "zod";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

/** Marks alerts as read. */
export const POST = memberRoute(z.object({ ids: z.array(z.uuid()).min(1).max(300) }), async ({ input, member }) => {
  await asMember(member.id, (db) => db("select app.notifications_read($1)", [input.ids]));
});
