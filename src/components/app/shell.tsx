"use client";

import {
  Bell, CalendarDays, ChevronsUpDown, Ellipsis, FileSpreadsheet, IndianRupee, LayoutDashboard, ListChecks, LogOut, Store, UserRound, UsersRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Menu, MenuItem } from "@/components/ui/menu";
import { api, messageOf } from "@/lib/api";
import { PAGES, pagesFor, type Member, type PageKey } from "@/lib/roles";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { useLiveRefresh } from "./live";
import { Avatar, roleNames } from "./person";

const ICONS: Record<PageKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  content: CalendarDays,
  tasks: ListChecks,
  clients: Store,
  payments: IndianRupee,
  import: FileSpreadsheet,
  team: UsersRound,
};

async function signOut() {
  try {
    await api("POST", "/api/auth/logout");
    window.location.assign("/login");
  } catch (error) {
    toast.error(messageOf(error));
  }
}

function AccountItems() {
  return (
    <>
      <MenuItem asChild>
        <Link href="/account">
          <UserRound aria-hidden /> Your account
        </Link>
      </MenuItem>
      <MenuItem onSelect={signOut}>
        <LogOut aria-hidden /> Sign out
      </MenuItem>
    </>
  );
}

/** How many alerts are new. Nothing at all when there are none. */
function Unread({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="grid h-5.5 min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[13px] leading-none font-bold text-white tabular-nums">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> new</span>
    </span>
  );
}

export function Shell({ member, unread, drawn, children }: { member: Member; unread: number; drawn: number; children: ReactNode }) {
  useLiveRefresh(drawn);
  const path = usePathname();
  const pages = pagesFor(member.roles);
  const isOpen = (page: PageKey) =>
    path === PAGES[page].href || (page === "clients" && path === PAGES.import.href) || path.startsWith(`${PAGES[page].href}/`);
  // Phones fit five buttons. When there are more pages, the fifth opens the rest.
  const tabs = pages.length > 5 ? pages.slice(0, 4) : pages;
  const more = pages.slice(tabs.length);
  const tabStyle = (on: boolean) =>
    cn(
      "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[13px] leading-tight font-medium [&_svg]:size-5.5",
      on ? "text-brand" : "text-ink-faint",
    );

  return (
    <div className="lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a
        href="#main"
        className="sr-only z-50 rounded-xl bg-ink px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r bg-surface p-4 lg:flex">
        <Link href="/" className="flex min-h-11 items-center rounded-lg px-2">
          <Brand />
        </Link>
        <nav aria-label="Main" className="flex-1">
          <ul className="space-y-1">
            {pages.map((page) => {
              const Icon = ICONS[page];
              return (
                <li key={page}>
                  <Link
                    href={PAGES[page].href}
                    aria-current={isOpen(page) ? "page" : undefined}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium text-ink-soft transition-colors hover:bg-ground hover:text-ink aria-[current=page]:bg-ground aria-[current=page]:font-semibold aria-[current=page]:text-ink [&[aria-current=page]_svg]:text-brand"
                  >
                    <Icon className="size-5" aria-hidden />
                    {text.pages[page]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <Link
          href="/notifications"
          aria-current={path === "/notifications" ? "page" : undefined}
          className="-mb-5 flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium text-ink-soft transition-colors hover:bg-ground hover:text-ink aria-[current=page]:bg-ground aria-[current=page]:font-semibold aria-[current=page]:text-ink"
        >
          <Bell className="size-5" aria-hidden />
          <span className="flex-1">Notifications</span>
          <Unread count={unread} />
        </Link>
        <Menu
          side="top"
          trigger={
            <button className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-ground">
              <Avatar name={member.fullName} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate font-semibold">{member.fullName}</span>
                <span className="block truncate text-sm text-ink-faint">{roleNames(member.roles)}</span>
              </span>
              <ChevronsUpDown className="size-4 text-ink-faint" aria-hidden />
            </button>
          }
        >
          <AccountItems />
        </Menu>
      </aside>

      <div className="min-w-0">
        <div className="flex items-center justify-between border-b bg-surface py-2 pr-2 pl-4 lg:hidden">
          <Link href="/" className="flex min-h-11 items-center rounded-lg">
            <Brand />
          </Link>
          <span className="flex items-center">
            <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="relative grid size-11 place-items-center rounded-full">
              <Bell className="size-6 text-ink-soft" aria-hidden />
              <span aria-hidden className="absolute top-0.5 left-6">
                <Unread count={unread} />
              </span>
            </Link>
            <Menu
              trigger={
                <button className="grid size-11 place-items-center rounded-full">
                  <span className="sr-only">Account menu for {member.fullName}</span>
                  <Avatar name={member.fullName} className="size-9" />
                </button>
              }
            >
              <AccountItems />
            </Menu>
          </span>
        </div>
        <main id="main" tabIndex={-1} className="mx-auto max-w-[84rem] px-4 pt-6 pb-28 focus:outline-none sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      {pages.length > 1 && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {tabs.map((page) => {
            const Icon = ICONS[page];
            return (
              <Link key={page} href={PAGES[page].href} aria-current={isOpen(page) ? "page" : undefined} className={tabStyle(isOpen(page))}>
                <Icon aria-hidden />
                {text.pages[page]}
              </Link>
            );
          })}
          {more.length > 0 && (
            <Menu
              side="top"
              trigger={
                <button className={tabStyle(more.some(isOpen))}>
                  <Ellipsis aria-hidden />
                  More
                </button>
              }
            >
              {more.map((page) => {
                const Icon = ICONS[page];
                return (
                  <MenuItem key={page} asChild>
                    <Link href={PAGES[page].href}>
                      <Icon aria-hidden /> {text.pages[page]}
                    </Link>
                  </MenuItem>
                );
              })}
            </Menu>
          )}
        </nav>
      )}
    </div>
  );
}
