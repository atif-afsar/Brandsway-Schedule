import "server-only";
import type { Platform } from "@/lib/clients";
import type { PostType } from "@/lib/cycles";
import type { ClientOption, Person, PostChange, PostDetail, PostRow, VersionView } from "@/lib/posts";
import type { Member } from "@/lib/roles";
import type { PostStatus } from "@/lib/status";
import { logoUrl } from "./clients";
import { asMember, type Db } from "./db";
import { Fail } from "./http";

type Row = {
  id: string;
  client_id: string;
  client_name: string;
  logo_url: string | null;
  type: PostType;
  topic: string | null;
  publish_date: string;
  internal_due_date: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  status: PostStatus;
  status_changed_at: Date;
  live_url: string | null;
  asset_url: string | null;
  seen: string;
};

const SELECT = `
  select p.id, p.client_id, c.name as client_name, c.logo_url, p.type, p.topic, p.publish_date, p.internal_due_date,
         p.assignee_id, coalesce(a.full_name, p.made_by) as assignee_name, p.status, p.status_changed_at, p.live_url, v.asset_url, p.updated_at::text as seen
  from posts p
  join app.client_basics() c on c.id = p.client_id
  left join profiles a on a.id = p.assignee_id
  left join post_versions v on v.id = p.current_version_id`;
/** As in the sheet: by day, and on one day in the order of its rows. */
const IN_DAY = "p.line nulls last, p.created_at, p.id";

const toPost = (row: Row): PostRow => ({
  id: row.id,
  clientId: row.client_id,
  clientName: row.client_name,
  clientLogo: logoUrl(row.client_id, row.logo_url),
  type: row.type,
  topic: row.topic,
  date: row.publish_date,
  dueDate: row.internal_due_date,
  assigneeId: row.assignee_id,
  assigneeName: row.assignee_name,
  status: row.status,
  since: row.status_changed_at.toISOString(),
  liveUrl: row.live_url,
  assetUrl: row.asset_url,
  seen: row.seen,
});

/** Posts in a date range, plus every late post, so old late work is never out of sight. */
export async function listPosts(member: Member, range: { from: string; to: string; today: string }): Promise<PostRow[]> {
  const rows = await asMember(member.id, (db) =>
    db<Row>(
      `${SELECT}
       where (p.publish_date >= $1 and p.publish_date < $2)
          or (p.publish_date < $3 and p.status not in ('posted', 'cancelled'))
       order by p.publish_date, lower(c.name), ${IN_DAY}`,
      [range.from, range.to, range.today],
    ),
  );
  return rows.map(toPost);
}

export async function listCyclePosts(member: Member, cycleId: string): Promise<PostRow[]> {
  const rows = await asMember(member.id, (db) =>
    db<Row>(`${SELECT} where p.cycle_id = $1 order by p.publish_date, ${IN_DAY}`, [cycleId]),
  );
  return rows.map(toPost);
}

/** Open work assigned to this person. */
export async function listTasks(member: Member): Promise<PostRow[]> {
  const rows = await asMember(member.id, (db) =>
    db<Row>(
      `${SELECT} where p.assignee_id = $1 and p.status not in ('posted', 'cancelled', 'approved') order by p.publish_date, ${IN_DAY}`,
      [member.id],
    ),
  );
  return rows.map(toPost);
}

export async function postRow(db: Db, id: string): Promise<PostRow> {
  const [row] = await db<Row>(`${SELECT} where p.id = $1`, [id]);
  if (!row) throw new Fail("NOT_FOUND");
  return toPost(row);
}

/** People who can be given posts, and clients that can have them. */
export const listChoices = (member: Member) =>
  asMember(member.id, async (db) => ({
    people: await db<Person>(
      `select id, full_name as name from profiles p where is_active and exists (
         select 1 from user_roles r where r.profile_id = p.id and r.role in ('owner', 'manager', 'creator'))
       order by lower(full_name)`,
    ),
    clients: await db<ClientOption>(
      `select c.id, c.name, min(y.start_date)::text as "from", max(y.end_date)::text as "to"
       from app.client_basics() c left join cycles y on y.client_id = c.id where c.status = 'active' group by c.id, c.name order by lower(c.name)`,
    ),
  }));

export async function getPost(member: Member, id: string): Promise<PostDetail | null> {
  return asMember(member.id, async (db) => {
    const [more] = await db<{
      caption: string | null;
      platforms: Platform[];
      current_version_id: string | null;
      start_date: string;
      end_date: string;
      drive_folder_url: string | null;
    }>(
      `select p.caption, p.platforms, p.current_version_id, y.start_date, y.end_date, c.drive_folder_url
       from posts p join cycles y on y.id = p.cycle_id join app.client_basics() c on c.id = p.client_id where p.id = $1`,
      [id],
    );
    if (!more) return null;
    const versions = (
      await db<{ id: string; version_no: number; preview_path: string | null; asset_url: string | null; caption: string | null; who: string; created_at: Date }>(
        `select v.id, v.version_no, v.preview_path, v.asset_url, v.caption, a.full_name as who, v.created_at
         from post_versions v join profiles a on a.id = v.created_by where v.post_id = $1 order by v.version_no desc`,
        [id],
      )
    ).map(
      (v): VersionView => ({
        id: v.id,
        number: v.version_no,
        // The file name is part of the address, so a replaced picture is never shown from memory.
        preview: v.preview_path && `/api/posts/${id}/preview?version=${v.id}&v=${v.preview_path.slice(0, 8)}`,
        assetUrl: v.asset_url,
        caption: v.caption,
        who: v.who,
        at: v.created_at.toISOString(),
      }),
    );
    const comments = await db<{ id: string; who: string; from_client: boolean; body: string; created_at: Date }>(
      `select m.id, coalesce(a.full_name, m.client_name) as who, m.author_id is null as from_client, m.body, m.created_at
       from post_comments m left join profiles a on a.id = m.author_id where m.post_id = $1 order by m.created_at, m.id`,
      [id],
    );
    // The database returns none of these to creators.
    const links = await db<{ id: string; who: string; created_at: Date; expires_at: Date; revoked: boolean }>(
      `select l.id, a.full_name as who, l.created_at, l.expires_at, l.revoked_at is not null as revoked
       from approval_link_posts i join approval_links l on l.id = i.link_id join profiles a on a.id = l.created_by
       where i.post_id = $1 and (l.sent_at is not null or l.revoked_at is null) order by l.created_at desc limit 5`,
      [id],
    );
    const history = await db<{ id: string; who: string; action: string; old: Record<string, unknown> | null; new: Record<string, unknown> | null; created_at: Date }>(
      `select id, actor_label as who, action, old_value as old, new_value as new, created_at
       from activity_log where entity_type = 'post' and entity_id = $1 order by created_at desc, id limit 200`,
      [id],
    );
    return {
      ...(await postRow(db, id)),
      caption: more.caption,
      platforms: more.platforms,
      cycle: { start: more.start_date, end: more.end_date },
      driveFolder: more.drive_folder_url,
      version: versions.find((v) => v.id === more.current_version_id) ?? null,
      versions,
      links: links.map((l) => ({ id: l.id, by: l.who, at: l.created_at.toISOString(), expires: l.expires_at.toISOString(), revoked: l.revoked })),
      comments: comments.map((c) => ({ id: c.id, who: c.who, fromClient: c.from_client, body: c.body, at: c.created_at.toISOString() })),
      history: history.map((h) => ({ id: h.id, who: h.who, action: h.action, old: h.old, new: h.new, at: h.created_at.toISOString() })),
    };
  });
}

const COLUMNS: Record<keyof PostChange, string> = {
  type: "type",
  topic: "topic",
  caption: "caption",
  platforms: "platforms",
  date: "publish_date",
  dueDate: "internal_due_date",
  assigneeId: "assignee_id",
  madeBy: "made_by",
  liveUrl: "live_url",
};
/** Database field names, for only the fields that were sent. */
export const changeRow = (change: PostChange) =>
  Object.fromEntries(
    Object.entries(change)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [COLUMNS[key as keyof PostChange], value]),
  );
