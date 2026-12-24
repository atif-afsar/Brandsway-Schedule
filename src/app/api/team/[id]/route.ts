import { memberSchema } from "@/lib/schemas";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";

export const PATCH = memberRoute(memberSchema, async ({ input, member, id }) => {
  await asMember(member.id, (db) =>
    db("select app.team_update($1, $2, $3, $4, $5, $6::text[]::member_role[])", [
      id,
      input.fullName,
      input.email,
      input.jobTitle,
      input.phone,
      input.roles,
    ]),
  );
});
