import { asMember } from "@/server/db";
import { memberRoute } from "@/server/http";
import { newToken } from "@/server/passwords";
import { joinUrl } from "@/server/team";

export const POST = memberRoute(undefined, async ({ member, id }) => {
  const { token, hash } = newToken();
  const [row] = await asMember(member.id, (db) =>
    db<{ kind: "invite" | "reset" }>("select app.team_new_link($1, $2) as kind", [id, hash]),
  );
  return { kind: row.kind, url: joinUrl(token) };
});
