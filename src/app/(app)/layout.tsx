import { Shell } from "@/components/app/shell";
import { requireMember } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  return <Shell member={await requireMember()}>{children}</Shell>;
}
