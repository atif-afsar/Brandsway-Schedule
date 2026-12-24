"use client";

import { useState, type FormEvent } from "react";
import { ApiError, messageOf } from "@/lib/api";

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
  return { onSubmit, busy, error, fields };
}
