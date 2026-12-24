"use client";

import { Bell, CalendarClock, CircleAlert, CircleCheck, IndianRupee, MessageSquareText, SearchCheck, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { announceChange } from "@/components/app/live";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { Alert, AlertType } from "@/lib/alerts";
import { api, messageOf } from "@/lib/api";
import { ago } from "@/lib/dates";
import { cn } from "@/lib/utils";

const LOOK: Record<AlertType, [LucideIcon, string]> = {
  assigned: [UserRound, "text-blue"],
  review: [SearchCheck, "text-violet"],
  changes: [MessageSquareText, "text-amber"],
  client_approved: [CircleCheck, "text-green"],
  client_changes_needed: [MessageSquareText, "text-amber"],
  late: [CircleAlert, "text-brand"],
  ending_week: [CalendarClock, "text-amber"],
  ending_tomorrow: [CalendarClock, "text-brand"],
  overdue: [IndianRupee, "text-brand"],
};

export function AlertList({ alerts, now }: { alerts: Alert[]; now: string }) {
  const [busy, setBusy] = useState(false);
  const unread = alerts.filter((alert) => !alert.read);
  const read = (ids: string[]) => api("POST", "/api/notifications", { ids }).then(announceChange);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        note={unread.length ? `${unread.length} new` : alerts.length ? "You've seen everything." : undefined}
        action={
          unread.length > 0 && (
            <Button
              look="plain"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await read(unread.flatMap((alert) => alert.ids)).catch((error) => toast.error(messageOf(error)));
                setBusy(false);
              }}
            >
              Mark all as read
            </Button>
          )
        }
      />
      {!alerts.length ? (
        <div className="rounded-3xl border bg-surface px-6 py-16 text-center">
          <Bell className="mx-auto size-9 text-ink-faint" aria-hidden />
          <h2 className="mt-3 text-xl font-bold">Nothing yet</h2>
          <p className="mt-1 text-ink-soft">New work, client answers and deadlines will show here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border bg-surface">
          {alerts.map((alert) => {
            const [Icon, colour] = LOOK[alert.type];
            return (
              <li key={alert.ids[0]}>
                <Link
                  href={alert.href}
                  // Opening it counts as read. If this fails it simply stays new.
                  onClick={() => void (alert.read || read(alert.ids).catch(() => {}))}
                  className={cn("flex min-h-16 items-start gap-3.5 px-4 py-3.5 hover:bg-sunken focus-visible:-outline-offset-2 sm:px-5", alert.read && "text-ink-soft")}
                >
                  <Icon className={cn("mt-0.5 size-5.5 shrink-0", alert.read ? "text-ink-faint" : colour)} aria-hidden />
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className={cn("block break-words", !alert.read && "font-semibold")}>{alert.title}</span>
                    <span className="block text-[15px] text-ink-soft">{alert.detail}</span>
                    <span className="block text-sm text-ink-faint">{ago(alert.at, Date.parse(now))}</span>
                  </span>
                  {!alert.read && (
                    <span className="mt-2 size-2.5 shrink-0 rounded-full bg-brand">
                      <span className="sr-only">New</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
