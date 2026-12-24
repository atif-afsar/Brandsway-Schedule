"use client";

import { toast } from "sonner";
import { announceChange } from "@/components/app/live";
import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, SelectField } from "@/components/ui/field";
import { api } from "@/lib/api";
import { POST_TYPES } from "@/lib/cycles";
import type { ClientOption, Person } from "@/lib/posts";
import { text } from "@/lib/text";

type Props = { clients: ClientOption[]; people: Person[]; clientId?: string; date: string; onClose: () => void };

export function NewPost({ clients, people, clientId, date, onClose }: Props) {
  const { onSubmit, onChange, busy, error, fields } = useSubmit(async (form) => {
    await api("POST", "/api/posts", {
      clientId: form.get("clientId"),
      type: form.get("type"),
      date: form.get("date"),
      topic: form.get("topic"),
      assigneeId: form.get("assigneeId") || null,
    });
    toast.success("Post added");
    announceChange();
    onClose();
  });
  return (
    <Dialog open onOpenChange={onClose} title="New post">
      <form onSubmit={onSubmit} onChange={onChange} noValidate className="mt-6 space-y-5">
        <SelectField label="Client" name="clientId" defaultValue={clientId}>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </SelectField>
        <Field label="Topic" name="topic" optional maxLength={200} error={fields.topic} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Publish date" name="date" type="date" defaultValue={date} error={fields.date} />
          <SelectField label="Type" name="type">
            {POST_TYPES.map((type) => (
              <option key={type} value={type}>
                {text.postTypes[type].one}
              </option>
            ))}
          </SelectField>
        </div>
        <SelectField label="Assigned to" name="assigneeId">
          <option value="">Unassigned</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </SelectField>
        <FormError>{error}</FormError>
        <Button type="submit" busy={busy} className="w-full">
          Add post
        </Button>
      </form>
    </Dialog>
  );
}
