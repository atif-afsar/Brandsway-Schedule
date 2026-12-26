import "server-only";
import type { ClientStatus, CycleView } from "@/lib/clients";
import { moneyNow, moneyOf, renewalState, type MoneyNow, type Overview } from "@/lib/dashboard";
import type { Member } from "@/lib/roles";
import { logoUrl } from "./clients";
import { asMember } from "./db";
import { listCharges } from "./payments";

export async function getOverview(member: Member, today: string): Promise<{ clients: Overview[]; money: MoneyNow }> {
  const [rows, charges] = await Promise.all([
    asMember(member.id, (db) =>
      db<{
        id: string; name: string; logo_url: string | null; status: ClientStatus;
        start_date: string | null; end_date: string; cycle_status: CycleView["status"]; renewal_decision: CycleView["decision"];
        total: number; posted: number; late: number; risk: number; waiting: number; at: Date | null; by: string;
      }>(
        `with open_posts as (
           select client_id,
                  count(*) filter (where publish_date < $1)::int as late,
                  count(*) filter (where publish_date between $1 and $1::date + 2 and status <> 'approved')::int as risk,
                  count(*) filter (where status = 'sent_to_client')::int as waiting
           from posts where status not in ('posted', 'cancelled') group by client_id)
         select c.id, c.name, c.logo_url, c.status, y.start_date, y.end_date, y.status as cycle_status, y.renewal_decision,
                coalesce(n.total, 0) as total, coalesce(n.posted, 0) as posted,
                coalesce(o.late, 0) as late, coalesce(o.risk, 0) as risk, coalesce(o.waiting, 0) as waiting,
                a.created_at as at, a.actor_label as by
         from clients c
         left join lateral (select * from cycles where client_id = c.id and status <> 'draft' order by start_date desc limit 1) y on true
         left join lateral (select count(*) filter (where status <> 'cancelled')::int as total,
                                   count(*) filter (where status = 'posted')::int as posted
                            from posts where cycle_id = y.id) n on true
         left join open_posts o on o.client_id = c.id
         left join lateral (select created_at, actor_label from activity_log
                            where client_id = c.id and entity_type = 'post' order by created_at desc limit 1) a on true
         order by lower(c.name)`,
        [today],
      ),
    ),
    listCharges(member),
  ]);
  const clients = rows.map((row) => {
    const cycle = row.start_date
      ? { start: row.start_date, end: row.end_date, status: row.cycle_status, decision: row.renewal_decision, total: row.total, posted: row.posted }
      : null;
    return {
      id: row.id,
      name: row.name,
      logo: logoUrl(row.id, row.logo_url),
      status: row.status,
      cycle,
      renewal: renewalState(row.status, cycle, today),
      late: row.late,
      risk: row.risk,
      waiting: row.waiting,
      ...moneyOf(charges.filter((charge) => charge.clientId === row.id), today),
      touched: row.at && { at: row.at.toISOString(), by: row.by },
    };
  });
  return { clients, money: moneyNow(charges, today) };
}
