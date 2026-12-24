"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { announceChange } from "@/components/app/live";
import { TYPE_ICON } from "@/components/clients/post-type";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inputStyle, SelectField } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import { dayName } from "@/lib/dates";
import type { Person, PostRow } from "@/lib/posts";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

type Props = { slots: PostRow[]; people: Person[]; showClient: boolean; onClose: () => void };

/** Every empty slot in one list. A list copied from Excel or WhatsApp fills the slots downwards. */
export function PlanMonth({ slots: server, people, showClient, onClose }: Props) {
  // Kept as it was when opened, so a change by someone else cannot move the lines while typing.
  const [slots] = useState(server);
  const [topics, setTopics] = useState<string[]>(() => slots.map(() => ""));
  const [person, setPerson] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const filled = topics.filter((topic) => topic.trim()).length;

  function paste(event: ClipboardEvent<HTMLInputElement>, index: number) {
    const lines = event.clipboardData.getData("text").split(/\r?\n/).map((line) => line.replace(/\t/g, " ").trim()).filter(Boolean);
    if (lines.length < 2) return;
    event.preventDefault();
    const room = slots.length - index;
    setTopics(topics.map((topic, at) => (at >= index && at - index < lines.length ? lines[at - index].slice(0, 200) : topic)));
    if (lines.length > room) toast.warning(`${lines.length - room} topics did not fit. There are no more empty posts.`);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!filled) return setError("Write at least one topic.");
    setBusy(true);
    setError(undefined);
    try {
      await api("POST", "/api/posts/plan", {
        posts: slots.flatMap(({ id, seen }, index) => {
          const topic = topics[index].trim();
          return topic ? [{ id, seen, topic, ...(person && { assigneeId: person }) }] : [];
        }),
      });
      toast.success(`${filled} ${filled === 1 ? "topic" : "topics"} saved`);
      announceChange();
      onClose();
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={onClose} title="Add topics" description="Type them, or paste a list: one topic per line.">
      <form onSubmit={onSubmit} noValidate className="mt-5">
        <ul className="space-y-2">
          {slots.map((slot, index) => {
            const Icon = TYPE_ICON[slot.type];
            const about = `${dayName(slot.date)}, ${text.postTypes[slot.type].one}`;
            return (
              <li key={slot.id} className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-sm leading-tight text-ink-soft">
                  <span className="flex items-center gap-1.5 font-semibold text-ink">
                    <Icon className="size-4 text-ink-faint" aria-hidden /> {text.postTypes[slot.type].one}
                  </span>
                  {dayName(slot.date)}
                  {showClient && <span className="block truncate">{slot.clientName}</span>}
                </span>
                <input
                  value={topics[index]}
                  maxLength={200}
                  aria-label={`Topic for ${about}${showClient ? `, ${slot.clientName}` : ""}`}
                  placeholder={index ? "" : "Type or paste here"}
                  onPaste={(event) => paste(event, index)}
                  onChange={(event) => setTopics(topics.with(index, event.target.value))}
                  className={cn(inputStyle, "h-11 min-w-0 flex-1")}
                />
              </li>
            );
          })}
        </ul>
        <div className="sticky -bottom-5 -mx-5 mt-5 space-y-4 border-t bg-surface px-5 py-4 sm:-bottom-7 sm:-mx-7 sm:px-7">
          <SelectField label="Who will make these?" value={person} onChange={(event) => setPerson(event.target.value)}>
            <option value="">Decide later</option>
            {people.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          <FormError>{error}</FormError>
          <Button type="submit" busy={busy} className="w-full">
            {filled ? `Save ${filled} ${filled === 1 ? "topic" : "topics"}` : "Save topics"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
