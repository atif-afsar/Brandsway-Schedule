import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { canSeeMoney } from "@/lib/roles";
import { requirePage } from "@/server/session";
import { NewClient } from "./new-client";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  const member = await requirePage("clients");
  return <NewClient money={canSeeMoney(member.roles)} now={today()} />;
}
