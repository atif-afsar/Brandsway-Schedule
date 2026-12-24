import type { Metadata } from "next";
import { listAlerts } from "@/server/alerts";
import { requireMember } from "@/server/session";
import { AlertList } from "./alert-list";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  return <AlertList alerts={await listAlerts(await requireMember())} now={new Date().toISOString()} />;
}
