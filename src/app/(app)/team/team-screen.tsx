"use client";

import { EllipsisVertical, KeyRound, Pencil, Search, UserPlus, UserRoundCheck, UserRoundX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import { Avatar, roleNames } from "@/components/app/person";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { api, messageOf } from "@/lib/api";
import type { TeamMember } from "@/lib/schemas";
import { cn, formatDate } from "@/lib/utils";
import { LinkShare, type SharedLink } from "./link-share";
import { MemberDialog } from "./member-dialog";

const VIEWS = { all: "Everyone", active: "Active", invited: "Invited", off: "Deactivated" } as const;
type View = keyof typeof VIEWS;
const stateOf = (person: TeamMember): Exclude<View, "all"> => (!person.isActive ? "off" : person.hasJoined ? "active" : "invited");

type Open =
  | { kind: "invite" }
  | { kind: "edit"; person: TeamMember }
  | { kind: "deactivate"; person: TeamMember }
  | { kind: "link"; link: SharedLink };

function State({ person }: { person: TeamMember }) {
  const state = stateOf(person);
  const expired = state === "invited" && !person.linkExpiresAt;
  return (
    <span className="text-[15px]">
      <span
        className={cn(
          "inline-flex h-7 items-center rounded-full px-3 text-sm font-semibold",
          state === "active" && "bg-green-wash text-green",
          state === "invited" && "bg-amber-wash text-amber",
          state === "off" && "bg-ground text-ink-faint",
        )}
      >
        {expired ? "Invite expired" : VIEWS[state]}
      </span>
      {state === "invited" && person.linkExpiresAt && (
        <span className="ml-2 text-sm whitespace-nowrap text-ink-faint">until {formatDate(person.linkExpiresAt)}</span>
      )}
    </span>
  );
}

export function TeamScreen({ team, me }: { team: TeamMember[]; me: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Open>();
  const [busy, setBusy] = useState(false);
  const close = () => setOpen(undefined);

  const words = search.trim().toLowerCase();
  const shown = team.filter(
    (person) =>
      (view === "all" || stateOf(person) === view) &&
      `${person.fullName} ${person.email} ${person.jobTitle ?? ""} ${roleNames(person.roles)}`.toLowerCase().includes(words),
  );
  const count = (key: View) => (key === "all" ? team.length : team.filter((person) => stateOf(person) === key).length);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      router.refresh();
    } catch (error) {
      toast.error(messageOf(error));
    }
    setBusy(false);
  }
  const makeLink = (person: TeamMember) =>
    run(async () => {
      const made = await api<Omit<SharedLink, "name">>("POST", `/api/team/${person.id}/link`);
      setOpen({ kind: "link", link: { ...made, name: person.fullName } });
    });
  const setActive = (person: TeamMember, active: boolean) =>
    run(async () => {
      await api("POST", `/api/team/${person.id}/active`, { active });
      toast.success(active ? `${person.fullName} can sign in again` : `${person.fullName} no longer has access`);
      close();
    });

  return (
    <>
      <PageHeader
        title="Team"
        note="Who can sign in, and what each person can see."
        action={
          <Button onClick={() => setOpen({ kind: "invite" })} className="max-sm:w-full">
            <UserPlus aria-hidden /> Invite someone
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="group" aria-label="Show" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <button
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 font-medium text-ink-soft transition-colors hover:bg-ink/6 aria-pressed:bg-ink aria-pressed:text-white"
            >
              {VIEWS[key]} <span className="tabular-nums opacity-85">{count(key)}</span>
            </button>
          ))}
        </div>
        <label className="relative block md:w-72">
          <span className="sr-only">Search the team</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email or role"
            className="h-11 w-full rounded-xl border border-line-strong/60 bg-surface pr-3 pl-10.5 placeholder:text-ink-faint hover:border-line-strong"
          />
        </label>
      </div>

      <div className="rounded-3xl border bg-surface">
        {shown.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-lg font-semibold">No one matches</p>
            <p className="text-ink-soft">Try another name, or show everyone.</p>
            <Button look="plain" className="mt-5" onClick={() => (setSearch(""), setView("all"))}>
              Show everyone
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((person) => (
              <li
                key={person.id}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3.5 gap-y-2 py-3.5 pr-2 pl-4 lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] lg:gap-x-5 lg:pr-3 lg:pl-5"
              >
                <Avatar name={person.fullName} className={cn(!person.isActive && "bg-ground text-ink-soft")} />
                <div className="min-w-0 leading-snug">
                  <p className="truncate font-semibold">
                    {person.fullName}
                    {person.id === me && <span className="font-normal text-ink-faint"> (you)</span>}
                  </p>
                  <p className="truncate text-[15px] text-ink-faint">{person.email}</p>
                </div>
                <div className="col-start-2 row-start-2 min-w-0 leading-snug lg:col-start-3 lg:row-start-1">
                  <p className="font-medium">{roleNames(person.roles)}</p>
                  {person.jobTitle && <p className="text-[15px] text-ink-faint">{person.jobTitle}</p>}
                </div>
                <div className="col-start-2 row-start-3 lg:col-start-4 lg:row-start-1">
                  <State person={person} />
                </div>
                <div className="col-start-3 row-start-1 lg:col-start-5">
                  <Menu
                    trigger={
                      <Button look="quiet" size="icon" aria-label={`Options for ${person.fullName}`} disabled={busy}>
                        <EllipsisVertical aria-hidden />
                      </Button>
                    }
                  >
                    <MenuItem onSelect={() => setOpen({ kind: "edit", person })}>
                      <Pencil aria-hidden /> Edit details and login
                    </MenuItem>
                    {person.isActive && (
                      <MenuItem onSelect={() => makeLink(person)}>
                        <KeyRound aria-hidden /> {person.hasJoined ? "Reset password" : "New invite link"}
                      </MenuItem>
                    )}
                    {person.isActive && person.id !== me && (
                      <MenuItem danger onSelect={() => setOpen({ kind: "deactivate", person })}>
                        <UserRoundX aria-hidden /> Deactivate
                      </MenuItem>
                    )}
                    {!person.isActive && (
                      <MenuItem onSelect={() => setActive(person, true)}>
                        <UserRoundCheck aria-hidden /> Reactivate
                      </MenuItem>
                    )}
                  </Menu>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {open?.kind === "invite" && <MemberDialog onClose={close} />}
      {open?.kind === "edit" && <MemberDialog person={open.person} onClose={close} />}
      {open?.kind === "link" && <LinkShare link={open.link} onClose={close} />}
      {open?.kind === "deactivate" && (
        <Dialog
          open
          onOpenChange={close}
          title={`Deactivate ${open.person.fullName}?`}
          description="They'll be signed out straight away and can't sign in. Their past work stays, and you can reactivate them later."
        >
          <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button look="plain" onClick={close}>
              Keep access
            </Button>
            <Button look="danger" busy={busy} onClick={() => setActive(open.person, false)}>
              Deactivate
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
