import { TYPE_ICON, typeCount } from "@/components/clients/post-type";
import { Workspace } from "@/components/posts/workspace";
import type { ClientView, CycleView } from "@/lib/clients";
import { POST_TYPES } from "@/lib/cycles";
import { addDays, longDay, shortDay } from "@/lib/dates";
import type { ClientOption, Person, PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { MonthPicker } from "./month-picker";

const CYCLE_STATUS = { draft: "Next month", active: "Current month", completed: "Finished" } as const;

type Props = {
  client: ClientView;
  cycle?: CycleView;
  /** Null when this person may see counts but not posts. */
  work: { posts: PostRow[]; people: Person[]; clients: ClientOption[] } | null;
  now: string;
};

export function ContentTab({ client, cycle, work, now }: Props) {
  if (!cycle) return <p className="rounded-3xl border bg-surface p-8 text-ink-soft">This client has no months yet.</p>;
  const total = (type: (typeof POST_TYPES)[number], status?: string) =>
    cycle.counts
      .filter((count) => count.type === type && count.status !== "cancelled" && (!status || count.status === status))
      .reduce((sum, count) => sum + count.posts, 0);
  const types = POST_TYPES.filter((type) => total(type) || cycle.package[type]);

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center gap-x-10 gap-y-5 rounded-3xl border bg-surface p-5 sm:px-6">
        <div className="max-sm:w-full">
          <p className="text-[15px] text-ink-faint">{cycle.status === "draft" && cycle.start <= now ? "Not renewed yet" : CYCLE_STATUS[cycle.status]}</p>
          {client.cycles.length > 1 ? (
            <MonthPicker client={client.id} current={cycle.id} months={client.cycles.map(({ id, start, end }) => ({ id, name: `${shortDay(start)} to ${longDay(addDays(end, -1))}` }))} />
          ) : (
            <h2 className="text-xl leading-snug font-bold">
              {shortDay(cycle.start)} to {longDay(addDays(cycle.end, -1))}
            </h2>
          )}
        </div>
        <ul className="grid flex-1 grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-8 gap-y-4 max-sm:w-full max-sm:flex-none">
          {types.map((type) => {
            const Icon = TYPE_ICON[type];
            const [all, posted] = [total(type), total(type, "posted")];
            return (
              <li key={type}>
                <span className="flex items-center gap-2.5">
                  <Icon className="size-5 text-ink-faint" aria-hidden />
                  <span className="flex-1 font-semibold">{text.postTypes[type].many}</span>
                  <span className="text-[15px] text-ink-soft">
                    {posted} of {all} posted
                  </span>
                </span>
                <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-green" style={{ width: `${all ? (posted / all) * 100 : 0}%` }} />
                </span>
                {all !== (cycle.package[type] ?? 0) && (
                  <p className="mt-1 text-sm text-ink-faint">Package: {typeCount(type, cycle.package[type] ?? 0)}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {work ? (
        <Workspace key={cycle.id} {...work} from={cycle.start} to={cycle.end} now={now} clientId={client.id} defaultView="calendar" />
      ) : (
        <p className="rounded-3xl border bg-surface p-6 text-ink-soft">
          Your role can see how many posts there are, but not the posts themselves.
        </p>
      )}
    </div>
  );
}
