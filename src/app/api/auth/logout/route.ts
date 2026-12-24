import { asVisitor } from "@/server/db";
import { visitorRoute } from "@/server/http";
import { clearSessionCookie, sessionHash } from "@/server/session";

export const POST = visitorRoute(undefined, async () => {
  const hash = await sessionHash();
  if (hash) await asVisitor((db) => db("select app.session_end($1)", [hash]));
  await clearSessionCookie();
});
