"use client";

import { useState, type FormEvent } from "react";
import { ApiError, messageOf } from "@/lib/api";

export function without(fields: Record<string, string>, event: FormEvent<HTMLFormElement>) {
  const { name } = event.target as HTMLInputElement;
  if (!(name in fields)) return fields;
  const rest = { ...fields };
  delete rest[name];
  return rest;
}

/** Runs a form: blocks double taps, and turns failures into field notes or one message. */
export function useSubmit(work: (form: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError(undefined);
    setFields({});
    try {
      await work(new FormData(form));
    } catch (problem) {
      const found = problem instanceof ApiError ? problem.fields : {};
      setFields(found);
      if (!Object.keys(found).length) setError(messageOf(problem));
      // Move to the first problem, so it is not missed on a small screen.
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
    }
    setBusy(false);
  }
  /** Clears a field's note as soon as it is edited. */
  const onChange = (event: FormEvent<HTMLFormElement>) => setFields((all) => without(all, event));
  return { onSubmit, onChange, busy, error, fields };
}
