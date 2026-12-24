import { joinSchema } from "@/lib/schemas";
import { asVisitor } from "@/server/db";
import { Fail, visitorRoute } from "@/server/http";
import { hashPassword, hashToken, newToken } from "@/server/passwords";
import { setSessionCookie } from "@/server/session";

export const POST = visitorRoute(joinSchema, async ({ input }) => {
  const link = hashToken(input.token);
  // Checked first so a made-up link cannot make the server do slow password work.
  const [valid] = await asVisitor((db) => db("select kind from app.link_info($1)", [link]));
  if (!valid) throw new Fail("LINK_EXPIRED");
  const password = await hashPassword(input.password);
  const { token, hash } = newToken();
  await asVisitor((db) => db("select app.link_use($1, $2, $3)", [link, password, hash]));
  await setSessionCookie(token);
});
