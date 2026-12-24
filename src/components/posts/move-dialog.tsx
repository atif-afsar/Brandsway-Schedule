"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextAreaField } from "@/components/ui/field";
import { text } from "@/lib/text";

type Props = {
  to: "changes_needed" | "posted";
  count: number;
  liveUrl?: string | null;
  onClose: () => void;
  onConfirm: (extra: { comment?: string; liveUrl?: string }) => void;
};

/** Asks for what a status needs: a reason for changes, or the live link of a published post. */
export function MoveDialog({ to, count, liveUrl, onClose, onConfirm }: Props) {
  const [value, setValue] = useState(to === "posted" ? (liveUrl ?? "") : "");
  const [error, setError] = useState<string>();
  const posted = to === "posted";

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const typed = value.trim();
    if (!posted && !typed) return setError(text.errors.COMMENT_REQUIRED);
    if (posted && typed && !/^https:\/\/\S+\.\S+/.test(typed)) return setError("Paste the full link, starting with https://");
    onConfirm(posted ? { liveUrl: typed } : { comment: typed });
  }
  const props = {
    value,
    error,
    autoFocus: true,
    onChange: (event: { target: { value: string } }) => (setValue(event.target.value), setError(undefined)),
  };
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={posted ? "Mark as posted" : "What needs to change?"}
      description={posted ? undefined : count > 1 ? `This note is added to all ${count} posts.` : "The person working on this post will see your note."}
    >
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        {posted ? (
          <Field label="Link to the live post" optional type="url" placeholder="https://www.instagram.com/p/…" {...props} />
        ) : (
          <TextAreaField label="Your note" rows={4} {...props} />
        )}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button look="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{posted ? "Mark as posted" : "Ask for changes"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
