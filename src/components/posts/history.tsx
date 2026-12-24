import type { Platform } from "@/lib/clients";
import type { PostType } from "@/lib/cycles";
import { dayName, formatMoment } from "@/lib/dates";
import type { PostDetail } from "@/lib/posts";
import type { PostStatus } from "@/lib/status";
import { text } from "@/lib/text";

type Entry = PostDetail["history"][number];

const FIELDS: Record<string, string> = {
  type: "Type",
  topic: "Topic",
  caption: "Caption",
  platforms: "Platforms",
  publish_date: "Publish date",
  internal_due_date: "Internal due date",
  live_url: "Live link",
  assignee: "Assigned to",
};

function show(field: string, value: unknown): string {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return "not set";
  if (field === "type") return text.postTypes[value as PostType].one;
  if (field === "publish_date" || field === "internal_due_date") return dayName(String(value));
  if (field === "platforms") return (value as Platform[]).map((platform) => text.platforms[platform]).join(", ");
  return String(value);
}

function describe({ action, old, new: next }: Entry): { title: string; lines: string[] } {
  switch (action) {
    case "post_created":
      return { title: "added this post", lines: [] };
    case "post_imported":
      return { title: `imported this post as ${text.status[next?.status as PostStatus]}`, lines: [] };
    case "status_changed": {
      const title = `${text.status[old?.status as PostStatus]} → ${text.status[next?.status as PostStatus]}`;
      const why = next?.edited ? "Sent back for a check because the post was edited" : next?.manual ? "Changed by hand, outside the usual steps" : null;
      return { title, lines: [why, next?.comment].filter(Boolean).map(String) };
    }
    case "post_updated":
      return {
        title: "edited the post",
        lines: Object.keys(next ?? {}).map((key) =>
          key === "caption" ? "Caption changed" : `${FIELDS[key] ?? key}: ${show(key, old?.[key])} → ${show(key, next?.[key])}`,
        ),
      };
    case "link_sent":
      return { title: "sent a new approval link", lines: [] };
    case "link_revoked":
      return { title: "turned off an approval link", lines: [] };
    case "creative_updated":
      return { title: next?.part === "preview" ? "added a preview" : "changed the Drive link", lines: next?.version ? [`Version ${next.version}`] : [] };
    default:
      return { title: "made a change", lines: [] };
  }
}

export function PostHistory({ entries }: { entries: Entry[] }) {
  return (
    <ol className="space-y-4 border-l-2 border-line pl-4">
      {entries.map((entry) => {
        const { title, lines } = describe(entry);
        return (
          <li key={entry.id}>
            <p>
              <strong className="font-semibold">{entry.who}</strong>
              {entry.action === "status_changed" ? ": " : " "}
              {title}
            </p>
            {lines.map((line) => (
              <p key={line} className="text-[15px] break-words text-ink-soft">
                {line}
              </p>
            ))}
            <time dateTime={entry.at} className="text-sm text-ink-faint">
              {formatMoment(entry.at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
