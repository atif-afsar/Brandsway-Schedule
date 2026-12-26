"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A row or column of choices where the highlight slides to the chosen one.
 * Until it has been measured, the chosen button shows its own highlight, so nothing flashes on a slow phone.
 */
export function Sliding({ pill, className, children, ...props }: ComponentProps<"div"> & { pill: string }) {
  const box = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = box.current!;
    const span = mark.current!;
    const place = () => {
      const chosen = root.querySelector<HTMLElement>("[aria-pressed=true], [aria-current=page]");
      if (!chosen?.offsetWidth) {
        delete root.dataset.slides;
        return;
      }
      const from = root.getBoundingClientRect();
      const to = chosen.getBoundingClientRect();
      span.style.width = `${to.width}px`;
      span.style.height = `${to.height}px`;
      span.style.transform = `translate(${to.left - from.left - root.clientLeft + root.scrollLeft}px, ${to.top - from.top - root.clientTop + root.scrollTop}px)`;
      root.dataset.slides = "";
      // The first time it is simply there. After that it moves.
      requestAnimationFrame(() => (span.style.transition = "transform 320ms var(--ease-out), width 320ms var(--ease-out), height 320ms var(--ease-out)"));
    };
    place();
    const size = new ResizeObserver(place);
    size.observe(root);
    const change = new MutationObserver(place);
    change.observe(root, { subtree: true, childList: true, characterData: true, attributeFilter: ["aria-pressed", "aria-current"] });
    return () => {
      size.disconnect();
      change.disconnect();
    };
  }, []);
  return (
    <div ref={box} className={cn("group/slide relative isolate", className)} {...props}>
      <span ref={mark} aria-hidden className={cn("pointer-events-none absolute top-0 left-0 -z-1 hidden group-data-slides/slide:block", pill)} />
      {children}
    </div>
  );
}
