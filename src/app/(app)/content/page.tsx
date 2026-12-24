import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { MonthLinks } from "@/components/posts/month-links";
import { Workspace } from "@/components/posts/workspace";
import { addMonths, today } from "@/lib/dates";
import { text } from "@/lib/text";
import { listChoices, listPosts } from "@/server/posts";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: text.pages.content };

export default async function ContentPage({ searchParams }: PageProps<"/content">) {
  const member = await requirePage("content");
  const { month: asked } = await searchParams;
  const now = today();
  const month = typeof asked === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(asked) ? asked : now.slice(0, 7);
  const [from, to] = [`${month}-01`, `${addMonths(month, 1)}-01`];
  const [posts, { people, clients }] = await Promise.all([listPosts(member, { from, to, today: now }), listChoices(member)]);
  return (
    <>
      <PageHeader title={text.pages.content} />
      <Workspace
        posts={posts}
        from={from}
        to={to}
        now={now}
        people={people}
        clients={clients}
        defaultView="table"
        lead={<MonthLinks month={month} current={now.slice(0, 7)} />}
      />
    </>
  );
}
