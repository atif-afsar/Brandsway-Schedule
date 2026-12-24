import "server-only";
import type { ApprovalView, NewLink } from "@/lib/approvals";
import type { Member } from "@/lib/roles";
import { asMember, asVisitor } from "./db";
import { hashToken, newToken } from "./passwords";

export async function createLink(member: Member, posts: string[]): Promise<NewLink> {
  const { token, hash } = newToken();
  return asMember(member.id, async (db) => {
    const [{ id }] = await db<{ id: string }>("select app.approval_create($1, $2) as id", [posts, hash]);
    const [about] = await db<{ name: string; whatsapp_group_name: string | null; empty: number }>(
      `select c.name, c.whatsapp_group_name, count(*) filter (where v.preview_path is null and v.asset_url is null and v.caption is null)::int as empty
       from approval_links l join clients c on c.id = l.client_id
       join approval_link_posts i on i.link_id = l.id join post_versions v on v.id = i.version_id
       where l.id = $1 group by c.id`,
      [id],
    );
    return { id, url: new URL(`/a/${token}`, process.env.APP_URL).href, client: about.name, group: about.whatsapp_group_name, empty: about.empty };
  });
}

export const viewLink = (token: string) =>
  asVisitor(async (db) => (await db<{ view: ApprovalView }>("select app.approval_view($1) as view", [hashToken(token)]))[0].view);
