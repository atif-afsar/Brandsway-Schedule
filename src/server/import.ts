import "server-only";
import type { KnownClient } from "@/lib/import";
import type { Member } from "@/lib/roles";
import { asMember } from "./db";

export type ImportClient = { id: string; name: string };
export const listImportClients = (member: Member) =>
  asMember(member.id, (db) => db<ImportClient>("select id, name from clients order by lower(name)"));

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
