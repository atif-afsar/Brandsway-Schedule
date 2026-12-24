import { loginSchema } from "@/lib/schemas";
import { homeFor, type Role } from "@/lib/roles";
import { asVisitor } from "@/server/db";
import { Fail, visitorRoute } from "@/server/http";
import { checkPassword, newToken } from "@/server/passwords";
import { setSessionCookie } from "@/server/session";

export const POST = visitorRoute(loginSchema, async ({ input, ip }) => {
  const [found] = await asVisitor((db) =>
    db<{ profile_id: string; password_hash: string | null }>("select * from app.login_lookup($1, $2)", [input.email, ip]),
  );
  if (!(await checkPassword(input.password, found?.password_hash))) {
    await asVisitor((db) => db("select app.login_failed($1, $2)", [input.email, ip]));
    throw new Fail("BAD_LOGIN");
  }
  const { token, hash } = newToken();
  const [member] = await asVisitor(async (db) => {
    await db("select app.session_start($1, $2)", [found.profile_id, hash]);
    return db<{ roles: Role[] }>("select roles::text[] as roles from app.session_member($1)", [hash]);
  });
  await setSessionCookie(token);
  return { home: homeFor(member.roles) };
});
