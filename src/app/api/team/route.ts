import { memberSchema } from "@/lib/schemas";
import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { newToken } from "@/server/passwords";
import { joinUrl, listTeam } from "@/server/team";

export const GET = memberRoute(undefined, async ({ member }) => ({ team: await listTeam(member) }));

export const POST = memberRoute(memberSchema, async ({ input, member }) => {
  const { token, hash } = newToken();
  await asMember(member.id, (db) =>
    db("select app.team_invite($1, $2, $3, $4, $5::text[]::member_role[], $6)", [
      input.fullName,
      input.email,
      input.jobTitle,
      input.phone,
      input.roles,
      hash,
    ]),
  );
  return { kind: "invite", url: joinUrl(token) };
});
