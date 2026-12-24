import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { canSeeMoney } from "@/lib/roles";
import { text } from "@/lib/text";
import { listClients } from "@/server/clients";
import { requirePage } from "@/server/session";
import { ClientList } from "./client-list";

export const metadata: Metadata = { title: text.pages.clients };

export default async function ClientsPage() {
  const member = await requirePage("clients");
  return <ClientList clients={await listClients(member)} money={canSeeMoney(member.roles)} now={today()} />;
}
