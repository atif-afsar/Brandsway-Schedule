import "server-only";
import { cache } from "react";
import { groupAlerts, type Alert, type AlertRow } from "@/lib/alerts";
import { managesPosts, type Member } from "@/lib/roles";
import { asMember } from "./db";

/** The newest alerts. Ones about posts or clients this person can no longer see are left out. */
export const listAlerts = cache(async (member: Member): Promise<Alert[]> => {
  const rows = await asMember(member.id, (db) =>
    db<Omit<AlertRow, "at"> & { at: Date }>(
      `select n.id, n.type, n.created_at::text as moment, n.created_at as at, n.read_at is not null as read, n.entity_id as "entityId",
              c.id as "clientId", c.name as client, p.topic as title, coalesce(b.due_date, y.end_date) as date
       from (select * from notifications order by created_at desc, id limit 300) n
       left join posts p on n.type in ('assigned', 'review', 'changes', 'client_approved', 'client_changes_needed', 'late') and p.id = n.entity_id
       left join cycles y on n.type in ('ending_week', 'ending_tomorrow', 'overdue') and y.id = n.entity_id
       left join cycle_billing b on n.type = 'overdue' and b.cycle_id = y.id
       join app.client_basics() c on c.id = coalesce(p.client_id, y.client_id)
       order by n.created_at desc, n.id`,
    ),
  );
  return groupAlerts(rows.map((row) => ({ ...row, at: row.at.toISOString() })), managesPosts(member.roles));
});
