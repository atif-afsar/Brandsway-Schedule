import type { PageKey } from "@/lib/roles";
import { POST_STATUSES } from "@/lib/status";
import { text } from "@/lib/text";
import { requirePage } from "@/server/session";
import { PageHeader } from "./page-header";
import { StatusBadge } from "./status-badge";

type UpcomingPage = keyof typeof text.upcoming;
const PHASE: Record<UpcomingPage, number> = { clients: 2, content: 3, tasks: 3, payments: 4, dashboard: 5, import: 7 };

/** Stands in for a screen that a later build phase delivers. Access rules already apply. */
export async function Upcoming({ page }: { page: UpcomingPage & PageKey }) {
  await requirePage(page);
  return (
    <>
      <PageHeader title={text.pages[page]} note={text.upcoming[page]} />
      <section className="rounded-3xl border bg-surface p-6 sm:p-8">
        <h2 className="text-xl font-bold">Not built yet</h2>
        <p className="mt-1 max-w-prose text-ink-soft">This screen arrives in phase {PHASE[page]} of the build plan.</p>
        {(page === "content" || page === "tasks") && (
          <>
            <h3 className="mt-7 mb-3 font-semibold">The steps each post will go through</h3>
            <ul className="flex flex-wrap gap-2">
              {POST_STATUSES.map((status) => (
                <li key={status}>
                  <StatusBadge status={status} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
