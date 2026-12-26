"use client";

import { useLayoutEffect, useRef } from "react";

/** A number that runs up to its value, and runs on when the value changes. The page itself always holds the real number. */
export function CountUp({ value, show }: { value: number; show: (value: number) => string }) {
  const span = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = value;
    const node = span.current?.firstChild;
    if (!node || from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let finished = false;
    node.nodeValue = show(from);
    const start = performance.now();
    const step = (time: number) => {
      const done = Math.min(1, Math.max(0, time - start) / 800);
      node.nodeValue = show(done === 1 ? value : Math.round((from + (value - from) * (1 - (1 - done) ** 3)) / 100) * 100);
      finished = done === 1;
      if (!finished) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      node.nodeValue = show(value);
      // Stopped halfway, so the next run starts from the same place.
      if (!finished) last.current = from;
    };
  }, [value, show]);
  return <span ref={span}>{show(value)}</span>;
}
