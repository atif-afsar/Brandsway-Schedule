import { Shell } from "@/components/app/shell";
import { listAlerts } from "@/server/alerts";
import { requireMember } from "@/server/session";

const serverTime = () => Date.now();

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // A second early, so no change can slip in while the page is being drawn.
  const drawn = serverTime() - 1000;
  const member = await requireMember();
  const unread = (await listAlerts(member)).filter((alert) => !alert.read).length;
  return (
    <Shell member={member} unread={unread} drawn={drawn}>
      {children}
    </Shell>
  );
}
