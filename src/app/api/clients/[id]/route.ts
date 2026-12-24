import { editProfileSchema } from "@/lib/clients";
import { asMember } from "@/server/db";
import { profileRow } from "@/server/clients";
import { memberRoute } from "@/server/http";

export const PATCH = memberRoute(editProfileSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) => db("select app.client_update($1, $2, $3)", [id, profileRow(input), input.seen]));
});
