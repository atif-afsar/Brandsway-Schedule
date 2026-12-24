"use client";

import { CalendarDays, CircleDot, MessageCircle, UserRound, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { announceChange } from "@/components/app/live";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Menu, MenuItem } from "@/components/ui/menu";
import { api, messageOf } from "@/lib/api";
import type { BulkChange, Person, PostRow } from "@/lib/posts";
import { POST_STATUSES } from "@/lib/status";
import { MoveDialog } from "./move-dialog";
import { SendDialog } from "./send-dialog";

type Props = { chosen: PostRow[]; people: Person[]; now: string; onClear: () => void };

/** Appears while posts are selected. Everything it does applies to all of them, or to none. */
export function BulkBar({ chosen, people, now, onClear }: Props) {
  const [asking, setAsking] = useState<"date" | "comment" | "send">();
  const [busy, setBusy] = useState(false);
  const ids = chosen.map((post) => post.id);
  const count = ids.length;
  // One link can hold many posts, but only for one client.
  const canSend = chosen.every((post) => post.clientId === chosen[0].clientId && ["internal_review", "sent_to_client"].includes(post.status));

  async function apply(change: BulkChange) {
    setAsking(undefined);
    setBusy(true);
    try {
      await api("POST", "/api/posts/bulk", { ids, change });
      toast.success(`${count} ${count === 1 ? "post" : "posts"} updated`);
      onClear();
    } catch (error) {
      toast.error(`Nothing was changed. ${messageOf(error)}`);
    }
    announceChange();
    setBusy(false);
  }

  return (
    <div
      role="region"
      aria-label="Selected posts"
      className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl animate-rise flex-wrap items-center gap-1 rounded-2xl bg-ink p-1.5 pl-4 text-white shadow-pop lg:bottom-6 [&_button]:text-white [&_button:hover]:bg-white/15"
    >
      {canSend && (
        <Button className="mb-1 -ml-2.5 w-[calc(100%+0.625rem)] bg-white/15 hover:bg-white/25" disabled={busy} onClick={() => setAsking("send")}>
          <MessageCircle aria-hidden /> Send to {chosen[0].clientName}
        </Button>
      )}
      <p role="status" className="mr-auto font-semibold whitespace-nowrap">
        {count}
        <span className="max-sm:sr-only"> selected</span>
      </p>
      <Menu
        side="top"
        trigger={
          <Button look="quiet" className="px-2.5" busy={busy}>
            <UserRound className="max-sm:hidden" aria-hidden /> Assign
          </Button>
        }
      >
        <MenuItem onSelect={() => apply({ assigneeId: null })}>Unassigned</MenuItem>
        {people.map((person) => (
          <MenuItem key={person.id} onSelect={() => apply({ assigneeId: person.id })}>
            {person.name}
          </MenuItem>
        ))}
      </Menu>
      <Menu
        side="top"
        trigger={
          <Button look="quiet" className="px-2.5" disabled={busy}>
            <CircleDot className="max-sm:hidden" aria-hidden /> Status
          </Button>
        }
      >
        {POST_STATUSES.map((status) => (
          <MenuItem key={status} onSelect={() => (status === "changes_needed" ? setAsking("comment") : void apply({ status }))}>
            <StatusBadge status={status} />
          </MenuItem>
        ))}
      </Menu>
      <Button look="quiet" className="px-2.5" disabled={busy} onClick={() => setAsking("date")}>
        <CalendarDays className="max-sm:hidden" aria-hidden /> Date
      </Button>
      <Button look="quiet" size="icon" aria-label="Clear selection" onClick={onClear}>
        <X aria-hidden />
      </Button>
      {asking === "send" && <SendDialog ids={ids} onClose={() => setAsking(undefined)} onDone={onClear} onByHand={() => void apply({ status: "sent_to_client" })} />}
      {asking === "comment" && (
        <MoveDialog
          to="changes_needed"
          count={count}
          onClose={() => setAsking(undefined)}
          onConfirm={({ comment }) => void apply({ status: "changes_needed", comment })}
        />
      )}
      {asking === "date" && (
        <Dialog open onOpenChange={() => setAsking(undefined)} title={`Move ${count} ${count === 1 ? "post" : "posts"} to one date`}>
          <form
            className="mt-6 space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              const date = String(new FormData(event.currentTarget).get("date"));
              if (date) void apply({ date });
            }}
          >
            <Field label="New publish date" name="date" type="date" required defaultValue={now} />
            <Button type="submit" className="w-full">
              Change date
            </Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
