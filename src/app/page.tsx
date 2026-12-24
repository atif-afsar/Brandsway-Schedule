import { redirect } from "next/navigation";
import { homeFor } from "@/lib/roles";
import { requireMember } from "@/server/session";

export default async function Home() {
  redirect(homeFor((await requireMember()).roles));
}
