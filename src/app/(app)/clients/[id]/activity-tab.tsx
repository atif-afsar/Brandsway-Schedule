import type { ActivityEntry, PaymentMethod, Platform } from "@/lib/clients";
import { POST_TYPES, type Package } from "@/lib/cycles";
import { typeCount } from "@/components/clients/post-type";
import { longDay } from "@/lib/dates";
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
};

function show(field: string, value: unknown): string {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return "not set";
  if (field === "price_paise") return formatMoney(Number(value));
  if (field === "due_date") return longDay(String(value));
  if (field === "platforms") return (value as Platform[]).map((platform) => text.platforms[platform]).join(", ");
  return Array.isArray(value) ? value.join(", ") : String(value);
}

const packageText = (pack: Package) =>
  POST_TYPES.filter((type) => pack[type]).map((type) => typeCount(type, pack[type]!)).join(", ");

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
