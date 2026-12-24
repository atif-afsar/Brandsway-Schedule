import { addDays, shortDay } from "./dates";

export const ALERT_TYPES = ["assigned", "review", "changes", "client_approved", "client_changes_needed", "late", "ending_week", "ending_tomorrow", "overdue"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export type AlertRow = {
  id: string;
  type: AlertType;
  /** The exact database moment. Alerts from one action share it. */
  moment: string;
  at: string;
  read: boolean;
  entityId: string;
  clientId: string;
  client: string;
  /** A post's topic. */
  title: string | null;
  /** The renewal date or due date. */
  date: string | null;
};
export type Alert = { ids: string[]; type: AlertType; at: string; read: boolean; title: string; detail: string; href: string };

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Joins alerts from the same action, such as 12 posts assigned at once, into one line. */
export function groupAlerts(rows: AlertRow[], manages: boolean): Alert[] {
  const groups = new Map<string, AlertRow[]>();
  for (const row of rows) {
    const key = `${row.type}|${row.moment}|${row.read}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    const n = group.length;
    const clients = [...new Set(group.map((row) => row.client))];
    const from = clients.length > 3 ? `${clients.slice(0, 2).join(", ")} and ${clients.length - 2} more` : clients.join(", ");
    const post = n === 1 ? (first.title ?? "A post") : "";
    const say: Record<AlertType, [string, string]> = {
      assigned: ["/my-tasks", n === 1 ? `New for you: ${post}` : `${count(n, "post")} assigned to you`],
      review: ["/content?status=internal_review", n === 1 ? `Ready to check: ${post}` : `${count(n, "post")} ready to check`],
      changes: ["/my-tasks", n === 1 ? `Changes needed: ${post}` : `Changes needed on ${count(n, "post")}`],
      client_approved: [manages ? "/content?status=approved" : "/my-tasks", n === 1 ? `Client approved: ${post}` : `Client approved ${count(n, "post")}`],
      client_changes_needed: [manages ? "/content?status=changes_needed" : "/my-tasks", n === 1 ? `Client asked for changes: ${post}` : `Client asked for changes on ${count(n, "post")}`],
      late: [manages ? "/content?late=1" : "/my-tasks", n === 1 ? `Late: ${post}` : `${count(n, "post")} became late`],
      ending_week: ["/clients", n === 1 ? "Month ends in a week" : `${count(n, "client")} end in a week`],
      ending_tomorrow: ["/clients", n === 1 ? "Month ends tomorrow. Renew, pause or stop?" : `${count(n, "client")} end tomorrow`],
      overdue: ["/payments", n === 1 ? "Payment overdue" : `${count(n, "payment")} overdue`],
    };
    const [many, title] = say[first.type];
    const one = first.type === "overdue" ? `/clients/${first.clientId}?tab=payments` : first.type.startsWith("ending") ? `/clients/${first.clientId}` : `/posts/${first.entityId}`;
    const day = n === 1 && first.date ? (first.type === "overdue" ? `, was due ${shortDay(first.date)}` : `, last day ${shortDay(addDays(first.date, -1))}`) : "";
    return { ids: group.map((row) => row.id), type: first.type, at: first.at, read: first.read, title, detail: from + day, href: n === 1 ? one : many };
  });
}
