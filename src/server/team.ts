import "server-only";
import type { Member, Role } from "@/lib/roles";
import type { TeamMember } from "@/lib/schemas";
import { asMember } from "./db";

export async function listTeam(member: Member): Promise<TeamMember[]> {
  const rows = await asMember(member.id, (db) =>
    db<{
      id: string;
      full_name: string;
      email: string;
      job_title: string | null;
      phone: string | null;
      is_active: boolean;
      has_joined: boolean;
      link_expires_at: Date | null;
      roles: Role[];
    }>(
      `select id, full_name, email, job_title, phone, is_active, has_joined, link_expires_at,
              roles::text[] as roles from app.team_list()`,
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    jobTitle: row.job_title,
    phone: row.phone,
    isActive: row.is_active,
    hasJoined: row.has_joined,
    linkExpiresAt: row.link_expires_at?.toISOString() ?? null,
    roles: row.roles,
  }));
}

export const joinUrl = (token: string) => new URL(`/join/${token}`, process.env.APP_URL).href;
