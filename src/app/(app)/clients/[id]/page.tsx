import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientLogo } from "@/components/clients/client-logo";
import { Sliding } from "@/components/ui/sliding";
import { endsIn, today } from "@/lib/dates";
import { canSeeMoney, managesPosts } from "@/lib/roles";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { getClient, listClientActivity } from "@/server/clients";
import { isId } from "@/server/http";
import { listChoices, listCyclePosts } from "@/server/posts";
import { listCharges, listPayments } from "@/server/payments";
import { requirePage } from "@/server/session";
import { ActivityTab } from "./activity-tab";
import { ContentTab } from "./content-tab";
import { DetailsTab } from "./details-tab";
import { PaymentsTab } from "./payments-tab";
import { Renewal } from "./renewal";

export const metadata: Metadata = { title: text.pages.clients };

const TABS = { content: "Content", payments: "Payments", details: "Details", activity: "Activity" } as const;
type Tab = keyof typeof TABS;

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const member = await requirePage("clients");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const client = isId(id) ? await getClient(member, id) : null;
  if (!client) notFound();

  const tab: Tab = typeof query.tab === "string" && Object.hasOwn(TABS, query.tab) && (query.tab !== "payments" || canSeeMoney(member.roles)) ? (query.tab as Tab) : "content";
  const now = today();
  const active = client.cycles.find((cycle) => cycle.status === "active");
  // With no current month, open the one that covers today even if it still waits for renewal.
  const cycle =
    client.cycles.find((item) => item.id === query.cycle) ??
    active ??
    client.cycles.find((item) => item.start <= now && item.end > now) ??
    client.cycles.find((item) => item.status === "completed") ??
    client.cycles[0];
  const money = canSeeMoney(member.roles);
  const tabs = (Object.keys(TABS) as Tab[]).filter((key) => key !== "payments" || money);
  // HR sees how many posts there are, but not the posts.
  const work =
    tab === "content" && cycle && managesPosts(member.roles)
      ? await Promise.all([listCyclePosts(member, cycle.id), listChoices(member)]).then(([posts, choices]) => ({ posts, ...choices }))
      : null;

  return (
    <>
      <Link href="/clients" className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4.5" aria-hidden /> Clients
      </Link>
      <div className="relative">
        <header className="mt-1 mb-5 flex items-center gap-4">
          <ClientLogo name={client.name} logo={client.logo} className="size-16 rounded-2xl text-xl" />
          <div className="min-w-0">
            <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight break-words sm:text-[2rem]">{client.name}</h1>
            <p className="text-ink-soft">
              {client.status !== "active"
                ? text.clientStatus[client.status]
                : active
                  ? `Month ends ${endsIn(active.end, now)}`
                  : "No active month"}
            </p>
          </div>
        </header>
        <Renewal client={client} owner={member.roles.includes("owner")} now={now} />
      </div>
      <nav aria-label="Client pages" className="mb-6 border-b">
        <Sliding pill="shadow-[inset_0_-3px_var(--color-brand)]" className="-mb-px flex gap-1">
        {tabs.map((key) => (
          <Link
            key={key}
            href={`/clients/${id}${key === "content" ? "" : `?tab=${key}`}`}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center justify-center px-4 font-semibold transition-colors max-sm:flex-1 max-sm:px-1",
              tab === key ? "text-ink" : "text-ink-faint hover:text-ink",
            )}
          >
            {TABS[key]}
          </Link>
        ))}
        </Sliding>
      </nav>
      <div key={tab} className="animate-page">
      {tab === "content" && <ContentTab client={client} cycle={cycle} work={work} now={now} />}
      {tab === "payments" && (
        <PaymentsTab charges={await listCharges(member, id)} payments={await listPayments(member, id)} owner={member.roles.includes("owner")} now={now} />
      )}
      {tab === "details" && <DetailsTab client={client} />}
      {tab === "activity" && <ActivityTab entries={await listClientActivity(member, id)} />}
      </div>
    </>
  );
}
