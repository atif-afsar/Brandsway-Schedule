import type { Slot } from "@/lib/cycles";
import { addDays, daysBetween, longDay, shortDay, weekday } from "@/lib/dates";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { TYPE_ICON } from "./post-type";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** One client month, from its own start date to its renewal date, with a mark for every post. */
export function CycleCalendar({ start, end, slots, now }: { start: string; end: string; slots: Slot[]; now: string }) {
  const lead = (weekday(start) + 6) % 7;
  const first = addDays(start, -lead);
  const weeks = Math.ceil((lead + daysBetween(start, end)) / 7);
  const byDay = new Map<string, Slot[]>();
  for (const slot of slots) byDay.set(slot.date, [...(byDay.get(slot.date) ?? []), slot]);
  return (
    <table className="w-full table-fixed border-separate border-spacing-1">
      <caption className="sr-only">
        Posts from {longDay(start)} to {longDay(addDays(end, -1))}
      </caption>
      <thead>
        <tr>
          {WEEK.map((day) => (
            <th key={day} scope="col" className="pb-1 text-[13px] font-medium text-ink-faint">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: weeks }, (_, week) => (
          <tr key={week}>
            {WEEK.map((_, index) => {
              const date = addDays(first, week * 7 + index);
              if (date < start || date >= end) return <td key={date} />;
              const posts = byDay.get(date) ?? [];
              return (
                <td
                  key={date}
                  className={cn(
                    "h-14 rounded-lg p-1.5 align-top sm:h-16",
                    posts.length ? "bg-ink text-white" : index === 6 ? "text-ink-faint" : "bg-ground text-ink-soft",
                    date < now && "opacity-55",
                    date === now && "outline-2 outline-offset-1 outline-brand",
                  )}
                >
                  <span className="block text-[13px] leading-none font-medium whitespace-nowrap">
                    {date.endsWith("-01") ? shortDay(date) : Number(date.slice(8))}
                    {/* The month name does not fit beside a two-digit day on phones. */}
                    {date === start && !date.endsWith("-01") && <span className="hidden sm:inline"> {shortDay(date).split(" ")[1]}</span>}
                    {date === now && <span className="sr-only"> (today)</span>}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1">
                    {posts.slice(0, 2).map((post, i) => {
                      const Icon = TYPE_ICON[post.type];
                      return (
                        <span key={i} title={text.postTypes[post.type].one}>
                          <Icon className="size-4 sm:size-4.5" aria-hidden />
                          <span className="sr-only">{text.postTypes[post.type].one}</span>
                        </span>
                      );
                    })}
                    {posts.length > 2 && <span className="text-[13px] leading-none font-semibold">+{posts.length - 2}</span>}
                  </span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
