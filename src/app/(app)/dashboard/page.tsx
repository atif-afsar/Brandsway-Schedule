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
  return <Dashboard clients={await getOverview(member, now)} now={now} at={new Date().toISOString()} />;
}
