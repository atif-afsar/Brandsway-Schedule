import { packageSchema } from "@/lib/clients";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const POST = memberRoute(packageSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.client_set_package($1, $2)", [id, input]));
});
