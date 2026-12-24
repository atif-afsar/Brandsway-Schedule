import "server-only";
import type { PostType } from "@/lib/cycles";
import type { KnownClient } from "@/lib/import";
import type { Existing } from "@/lib/sheet";
import type { Member } from "@/lib/roles";
import { asMember } from "./db";

export type ImportClient = { id: string; name: string; billingDay: number };
export const listImportClients = (member: Member) =>
  asMember(member.id, (db) => db<ImportClient>('select id, name, billing_day as "billingDay" from clients order by lower(name)'));

/** What a client already has, so the preview can spot repeats and missing months. */
export const existingContent = (member: Member, clientId: string): Promise<Existing> =>
  asMember(member.id, async (db) => ({
    cycles: await db<{ start: string; end: string }>("select start_date as start, end_date as end from cycles where client_id = $1 order by start_date", [clientId]),
    posts: await db<{ date: string; type: PostType; topic: string | null }>("select publish_date as date, type, topic from posts where client_id = $1", [clientId]),
  }));

export const listKnownClients = (member: Member) =>
  asMember(member.id, (db) =>
    db<KnownClient>(
      `select c.id, c.name, coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'start', y.start_date, 'end', y.end_date, 'status', y.status,
                'charged', b.id is not null, 'price', b.price_paise, 'payments', coalesce(p.list, '[]')) order by y.start_date) filter (where y.id is not null), '[]') as months
       from clients c left join cycles y on y.client_id = c.id left join cycle_billing b on b.cycle_id = y.id
       left join (select cycle_id, jsonb_agg(jsonb_build_object('amount', amount_paise, 'paidOn', paid_on)) as list
                  from payments where voided_at is null group by cycle_id) p on p.cycle_id = y.id
       group by c.id order by lower(c.name)`,
    ),
  );
