import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { canSeeMoney, managesPosts } from "@/lib/roles";
import { text } from "@/lib/text";
import { listImportClients, listKnownClients } from "@/server/import";
import { listChoices } from "@/server/posts";
import { requirePage } from "@/server/session";
import { ImportScreen } from "./import-screen";

export const metadata: Metadata = { title: text.pages.import };

export default async function ImportPage() {
  const member = await requirePage("import");
  const content = managesPosts(member.roles);
  const money = canSeeMoney(member.roles);
  const [clients, { people }, known] = await Promise.all([
    listImportClients(member),
    content ? listChoices(member) : { people: [] },
    money ? listKnownClients(member) : [],
  ]);
  return <ImportScreen content={content} money={money} clients={clients} people={people} known={known} now={today()} />;
}
