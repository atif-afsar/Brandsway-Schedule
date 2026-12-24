import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { canOpen, homeFor, type Member, type PageKey, type Role } from "@/lib/roles";
import { asVisitor } from "./db";
import { hashToken } from "./passwords";

const secure = (process.env.APP_URL ?? "").startsWith("https://");
// The __Host- prefix stops other sites on the same parent domain from setting this cookie.
const COOKIE = secure ? "__Host-session" : "session";

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  (await cookies()).set(COOKIE, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
}

export async function sessionHash(): Promise<Buffer | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? hashToken(token) : null;
}

/** The signed-in person, checked against the database once per request. */
export const currentMember = cache(async (): Promise<Member | null> => {
  const hash = await sessionHash();
  if (!hash) return null;
  const [row] = await asVisitor((db) =>
    db<{ id: string; full_name: string; job_title: string | null; email: string; roles: Role[]; agency_name: string }>(
      "select id, full_name, job_title, email, roles::text[] as roles, agency_name from app.session_member($1)",
      [hash],
    ),
  );
  return row
    ? {
        id: row.id,
        fullName: row.full_name,
        jobTitle: row.job_title,
        email: row.email,
        roles: row.roles,
        agencyName: row.agency_name,
      }
    : null;
});

export async function requireMember(): Promise<Member> {
  return (await currentMember()) ?? redirect("/login");
}

/** For pages: sends people without access to their own home page. */
export async function requirePage(page: PageKey): Promise<Member> {
  const member = await requireMember();
  if (!canOpen(member.roles, page)) redirect(homeFor(member.roles));
  return member;
}
