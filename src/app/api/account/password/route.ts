import { passwordSchema } from "@/lib/schemas";
import { asMember } from "@/server/db";
import { Fail, memberRoute } from "@/server/http";
import { checkPassword, hashPassword } from "@/server/passwords";
import { sessionHash } from "@/server/session";

export const POST = memberRoute(passwordSchema, async ({ input, member }) => {
  const [row] = await asMember(member.id, (db) => db<{ hash: string }>("select app.my_password_hash() as hash"));
  if (!(await checkPassword(input.current, row?.hash))) {
    throw new Fail("CHECK_FIELDS", { current: "Your current password isn't right" });
  }
  const password = await hashPassword(input.password);
  await asMember(member.id, async (db) => db("select app.password_change($1, $2)", [password, await sessionHash()]));
});
