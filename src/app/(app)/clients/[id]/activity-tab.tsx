import type { ActivityEntry, PaymentMethod, Platform } from "@/lib/clients";
import { POST_TYPES, type Package } from "@/lib/cycles";
import { typeCount } from "@/components/clients/post-type";
import { addDays, longDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { text } from "@/lib/text";

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

const FIELDS: Record<string, string> = {
  name: "Name",
  contact_name: "Contact person",
  contact_phone: "Phone",
  whatsapp_group_name: "WhatsApp group",
  platforms: "Platforms",
  brand_colors: "Brand colours",
  drive_folder_url: "Drive folder",
  price_paise: "Price",
  due_date: "Due date",
  discount_paise: "Discount",
  amount_paise: "Amount",
  paid_on: "Received on",
  method: "Paid by",
  reference: "Reference",
  note: "Note",
};

function show(field: string, value: unknown): string {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return "not set";
  if (field.endsWith("_paise")) return formatMoney(Number(value));
  if (field === "method") return text.methods[value as PaymentMethod];
  if (field === "due_date" || field === "paid_on") return longDay(String(value));
  if (field === "platforms") return (value as Platform[]).map((platform) => text.platforms[platform]).join(", ");
  return Array.isArray(value) ? value.join(", ") : String(value);
}

const packageText = (pack: Package) =>
  POST_TYPES.filter((type) => pack[type]).map((type) => typeCount(type, pack[type]!)).join(", ");

const period = (value: ActivityEntry["new"]) => `${longDay(String(value?.start_date))} to ${longDay(addDays(String(value?.end_date), -1))}`;

/** One plain sentence, plus the old and new value of anything that changed. */
function describe({ action, old, new: next }: ActivityEntry): { title: string; lines: string[] } {
  const changes = () => Object.keys(next ?? {}).map((key) => `${FIELDS[key] ?? key}: ${show(key, old?.[key])} → ${show(key, next?.[key])}`);
  switch (action) {
    case "client_created":
      return { title: "added this client", lines: next?.package ? [packageText(next.package as Package)] : [] };
    case "client_updated":
      return { title: "edited the profile", lines: changes() };
    case "logo_updated":
      return { title: "changed the logo", lines: [] };
    case "package_updated": {
      const keys = POST_TYPES.filter((type) => old?.[type] !== next?.[type]);
      return {
        title: "changed the package",
        lines: keys.map((type) => `${text.postTypes[type].many}: ${old?.[type] ?? 0} → ${next?.[type] ?? 0}`),
      };
    }
    case "price_set":
      return {
        title: old ? "changed the price" : "set the price",
        lines: old ? changes() : [`${show("price_paise", next?.price_paise)}, due ${show("due_date", next?.due_date)}`],
      };
    case "payment_added":
      return {
        title: "added a payment",
        lines: next?.amount_paise
          ? [`${formatMoney(Number(next.amount_paise))} by ${text.methods[next.method as PaymentMethod]} on ${longDay(String(next.paid_on))}`]
          : [],
      };
    case "payment_updated":
      return { title: "corrected a payment", lines: changes() };
    case "payment_voided":
      return { title: `voided a payment of ${show("amount_paise", old?.amount_paise)}`, lines: [String(next?.reason ?? "")] };
    case "charge_updated":
      return {
        title: `changed the price for the month from ${longDay(String(next?.start_date))}`,
        lines: ["price_paise", "discount_paise", "due_date"]
          .filter((key) => old?.[key] !== next?.[key])
          .map((key) => `${FIELDS[key]}: ${show(key, old?.[key])} → ${show(key, next?.[key])}`),
      };
    case "client_renewed":
    case "renewal_edited":
    case "client_resumed":
      return {
        title: { client_renewed: "renewed the client", renewal_edited: "changed the renewal", client_resumed: "started the client again" }[action],
        lines: [period(next), packageText((next?.package ?? {}) as Package)],
      };
    case "client_paused":
      return { title: "paused the client", lines: [`Last day: ${longDay(addDays(String(next?.end_date), -1))}`] };
    case "client_stopped":
      return { title: "stopped the client", lines: [`Last day: ${longDay(addDays(String(next?.end_date), -1))}`] };
    case "month_prepared":
      return { title: "prepared the next month", lines: [period(next)] };
    case "month_started":
      return { title: "started the month", lines: [period(next)] };
    case "month_added":
      return { title: "added a past month", lines: [period(next)] };
    case "content_imported":
      return { title: `imported ${next?.posts} posts from a sheet`, lines: [] };
    case "month_ended":
      return { title: "closed the month", lines: [period(next)] };
    default:
      return { title: "made a change", lines: [] };
  }
}

export function ActivityTab({ entries }: { entries: ActivityEntry[] }) {
  if (!entries.length) return <p className="rounded-3xl border bg-surface p-8 text-ink-soft">No changes yet.</p>;
  return (
    <ol className="divide-y divide-line rounded-3xl border bg-surface">
      {entries.map((entry) => {
        const { title, lines } = describe(entry);
        return (
          <li key={entry.id} className="px-5 py-4 sm:flex sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <p>
                <strong className="font-semibold">{entry.who}</strong> {title}
              </p>
              {lines.map((line) => (
                <p key={line} className="text-[15px] break-words text-ink-soft">
                  {line}
                </p>
              ))}
            </div>
            <time dateTime={entry.at} className="text-[15px] whitespace-nowrap text-ink-faint">
              {when.format(new Date(entry.at))}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
