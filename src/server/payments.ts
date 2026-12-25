import "server-only";
import type { PaymentMethod } from "@/lib/clients";
import type { Charge, Payment } from "@/lib/payments";
import type { Member } from "@/lib/roles";
import { logoUrl } from "./clients";
import { asMember } from "./db";

/** Every month that has a charge, newest first. The database returns nothing to people who may not see money. */
export async function listCharges(member: Member, clientId: string | null = null): Promise<Charge[]> {
  const rows = await asMember(member.id, (db) =>
    db<{
      cycle_id: string; client_id: string; name: string; logo_url: string | null; current: boolean; start_date: string; end_date: string;
      price_paise: number | null; discount_paise: number; due_date: string | null; received: number;
    }>(
      `select y.id as cycle_id, c.id as client_id, c.name, c.logo_url, c.status <> 'inactive' as current, y.start_date, y.end_date,
              b.price_paise, b.discount_paise, b.due_date, coalesce(p.received, 0)::bigint as received
       from cycle_billing b
       join cycles y on y.id = b.cycle_id
       join clients c on c.id = y.client_id
       left join (select cycle_id, sum(amount_paise) as received from payments where voided_at is null group by cycle_id) p
         on p.cycle_id = y.id
       where $1::uuid is null or c.id = $1
       order by y.start_date desc, lower(c.name)`,
      [clientId],
    ),
  );
  return rows.map((row) => ({
    cycleId: row.cycle_id,
    clientId: row.client_id,
    clientName: row.name,
    clientLogo: logoUrl(row.client_id, row.logo_url),
    current: row.current,
    start: row.start_date,
    end: row.end_date,
    price: row.price_paise,
    discount: row.discount_paise,
    dueDate: row.due_date,
    received: row.received,
  }));
}

export async function listPayments(member: Member, clientId: string | null = null): Promise<Payment[]> {
  const rows = await asMember(member.id, (db) =>
    db<{
      id: string; cycle_id: string; amount_paise: number; paid_on: string; method: PaymentMethod; reference: string | null; note: string | null;
      by_name: string; voided_at: Date | null; voided_name: string; void_reason: string; seen: string;
    }>(
      `select p.id, p.cycle_id, p.amount_paise, p.paid_on, p.method, p.reference, p.note, r.full_name as by_name,
              p.voided_at, v.full_name as voided_name, p.void_reason, p.updated_at::text as seen
       from payments p join cycles y on y.id = p.cycle_id
       join profiles r on r.id = p.recorded_by left join profiles v on v.id = p.voided_by
       where $1::uuid is null or y.client_id = $1 order by p.paid_on desc, p.created_at desc`,
      [clientId],
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    cycleId: row.cycle_id,
    amount: row.amount_paise,
    paidOn: row.paid_on,
    method: row.method,
    reference: row.reference,
    note: row.note,
    by: row.by_name,
    voided: row.voided_at && { by: row.voided_name, reason: row.void_reason, at: row.voided_at.toISOString() },
    seen: row.seen,
  }));
}
