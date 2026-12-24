import type { PageKey } from "@/lib/roles";
import { text } from "@/lib/text";
import { requirePage } from "@/server/session";
import { PageHeader } from "./page-header";

type UpcomingPage = keyof typeof text.upcoming;
const PHASE: Record<UpcomingPage, number> = { payments: 4, dashboard: 5, import: 7 };

/** Stands in for a screen that a later build phase delivers. Access rules already apply. */
export async function Upcoming({ page }: { page: UpcomingPage & PageKey }) {
  await requirePage(page);
  return (
    <>
      <PageHeader title={text.pages[page]} note={text.upcoming[page]} />
      <section className="rounded-3xl border bg-surface p-6 sm:p-8">
        <h2 className="text-xl font-bold">Not built yet</h2>
        <p className="mt-1 max-w-prose text-ink-soft">This screen arrives in phase {PHASE[page]} of the build plan.</p>
      </section>
    </>
  );
}
