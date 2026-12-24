"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

const EVENT = "brandsway-change";
/** Say that something was saved here, so everything on screen catches up. */
export const announceChange = () => window.dispatchEvent(new Event(EVENT));

/** Runs shortly after a change, once, even when many arrive together. */
export function useOnChange(work: () => void) {
  const latest = useRef(work);
  useEffect(() => {
    latest.current = work;
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => latest.current(), 250);
    };
    window.addEventListener(EVENT, soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(EVENT, soon);
    };
  }, []);
}

/** Keeps every open screen up to date with what other people change. */
export function useLiveRefresh(drawn: number) {
  const router = useRouter();
  const latest = useRef(drawn);
  useEffect(() => {
    latest.current = drawn;
  });
  useOnChange(() => router.refresh());
  useEffect(() => {
    let source: EventSource | undefined;
    const open = () => {
      source = new EventSource(`/api/live?drawn=${latest.current}`);
      source.onmessage = announceChange;
    };
    // A hidden tab does not need a connection. It catches up when it is opened again.
    const onVisibility = () => {
      source?.close();
      if (!document.hidden) {
        open();
        announceChange();
      }
    };
    if (!document.hidden) open();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      source?.close();
    };
  }, []);
}
