import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { text } from "@/lib/text";
import { getOverview } from "@/server/dashboard";
import { requirePage } from "@/server/session";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: text.pages.dashboard };

export default async function DashboardPage() {
  const member = await requirePage("dashboard");
  const now = today();
  const { clients, money } = await getOverview(member, now);
  return <Dashboard clients={clients} money={money} name={member.fullName.split(" ")[0]} now={now} at={new Date().toISOString()} />;
}
