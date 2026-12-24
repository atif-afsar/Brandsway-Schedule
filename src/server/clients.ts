import "server-only";
import type { ActivityEntry, ClientRow, ClientStatus, ClientView, CycleView, Platform, Profile } from "@/lib/clients";
import type { Package, PostType, Slot } from "@/lib/cycles";
import { canSeeMoney, type Member } from "@/lib/roles";
import { asMember, type Db } from "./db";

/** The version in the address changes with the picture, so browsers can keep it for a long time. */
const logoUrl = (id: string, file: string | null) => (file ? `/api/clients/${id}/logo?v=${file.slice(0, 8)}` : null);

/** Database field names for a client's profile. */
export const profileRow = (p: Profile) => ({
  name: p.name,
  contact_name: p.contactName,
  contact_phone: p.contactPhone,
  whatsapp_group_name: p.whatsappGroupName,
  platforms: p.platforms,
  brand_colors: p.brandColors,
  drive_folder_url: p.driveFolderUrl,
});

export async function listClients(member: Member): Promise<ClientRow[]> {
  const rows = await asMember(member.id, (db) =>
    db<{
      id: string;
      name: string;
      logo_url: string | null;
      status: ClientStatus;
      start_date: string | null;
      end_date: string;
      total: number;
      posted: number;
      price_paise: number | null;
    }>(
      `select c.id, c.name, c.logo_url, c.status, y.start_date, y.end_date, b.price_paise,
              coalesce(n.total, 0)::int as total, coalesce(n.posted, 0)::int as posted
       from clients c
       left join lateral (select * from cycles where client_id = c.id and status = 'active'
                          order by start_date desc limit 1) y on true
       left join cycle_billing b on b.cycle_id = y.id
       left join (select cycle_id, sum(posts) filter (where status <> 'cancelled') as total,
                         sum(posts) filter (where status = 'posted') as posted
                  from app.cycle_counts() group by cycle_id) n on n.cycle_id = y.id
       order by lower(c.name)`,
    ),
  );
  const money = canSeeMoney(member.roles);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    logo: logoUrl(row.id, row.logo_url),
    status: row.status,
    cycle: row.start_date ? { start: row.start_date, end: row.end_date, total: row.total, posted: row.posted } : null,
    ...(money && { price: row.price_paise }),
  }));
}

const toPackage = (rows: { post_type: PostType; quantity: number }[]) =>
  Object.fromEntries(rows.map((row) => [row.post_type, row.quantity])) as Package;

export async function getClient(member: Member, id: string): Promise<ClientView | null> {
  return asMember(member.id, async (db) => {
    const [row] = await db<{
      name: string;
      logo_url: string | null;
      contact_name: string | null;
      contact_phone: string | null;
      whatsapp_group_name: string | null;
      platforms: Platform[];
      brand_colors: string[];
      drive_folder_url: string | null;
      billing_day: number;
      status: ClientStatus;
      seen: string;
    }>("select *, updated_at::text as seen from clients where id = $1", [id]);
    if (!row) return null;
    const pack = await db<{ post_type: PostType; quantity: number }>(
      "select post_type, quantity from package_items where client_id = $1",
      [id],
    );
    const cycles = await db<{ id: string; start_date: string; end_date: string; status: CycleView["status"] }>(
      "select id, start_date, end_date, status from cycles where client_id = $1 order by start_date desc",
      [id],
    );
    const ids = cycles.map((cycle) => cycle.id);
    const items = await db<{ cycle_id: string; post_type: PostType; quantity: number }>(
      "select cycle_id, post_type, quantity from cycle_items where cycle_id = any($1)",
      [ids],
    );
    const counts = await db<{ cycle_id: string; type: PostType; status: string; posts: number }>(
      "select cycle_id, post_type as type, status, posts from app.cycle_counts() where cycle_id = any($1)",
      [ids],
    );
    const current = cycles.find((cycle) => cycle.status === "active");
    const [bill] = await db<{ price_paise: number | null; due_date: string | null }>(
      "select price_paise, due_date from cycle_billing where cycle_id = $1",
      [current?.id ?? null],
    );
    return {
      id,
      name: row.name,
      logo: logoUrl(id, row.logo_url),
      status: row.status,
      contactName: row.contact_name,
      contactPhone: row.contact_phone,
      whatsappGroupName: row.whatsapp_group_name,
      platforms: row.platforms,
      brandColors: row.brand_colors,
      driveFolderUrl: row.drive_folder_url,
      billingDay: row.billing_day,
      seen: row.seen,
      package: toPackage(pack),
      cycles: cycles.map((cycle) => ({
        id: cycle.id,
        start: cycle.start_date,
        end: cycle.end_date,
        status: cycle.status,
        package: toPackage(items.filter((item) => item.cycle_id === cycle.id)),
        counts: counts.filter((count) => count.cycle_id === cycle.id).map(({ type, status, posts }) => ({ type, status, posts })),
      })),
      ...(canSeeMoney(member.roles) && { billing: bill ? { price: bill.price_paise, dueDate: bill.due_date } : null }),
    };
  });
}

/** Empty for HR, who may see counts but not posts. */
export const listSlots = (member: Member, cycleId: string) =>
  asMember(member.id, (db: Db) =>
    db<Slot & { id: string; topic: string | null }>(
      "select id, type, topic, publish_date as date from posts where cycle_id = $1 and status <> 'cancelled' order by publish_date, type",
      [cycleId],
    ),
  );

export async function listClientActivity(member: Member, id: string): Promise<ActivityEntry[]> {
  const rows = await asMember(member.id, (db) =>
    db<Omit<ActivityEntry, "at"> & { at: Date }>(
      `select id, actor_label as who, action, old_value as old, new_value as new, created_at as at
       from activity_log where client_id = $1 and entity_type in ('client', 'cycle', 'payment')
       order by created_at desc, id limit 100`,
      [id],
    ),
  );
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}
