import type { Metadata } from "next";
import { text } from "@/lib/text";
import { requirePage } from "@/server/session";
import { listTeam } from "@/server/team";
import { TeamScreen } from "./team-screen";

export const metadata: Metadata = { title: text.pages.team };

export default async function TeamPage() {
  const member = await requirePage("team");
  return <TeamScreen team={await listTeam(member)} me={member.id} />;
}
