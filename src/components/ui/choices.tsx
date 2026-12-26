"use client";

import { Sliding } from "./sliding";

/** The rounded filters above a list, each with how many it holds. */
export function Choices<K extends string>({ label, options, value, onPick }: { label: string; options: { key: K; name: string; count: number }[]; value: K; onPick: (key: K) => void }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
      <Sliding role="group" aria-label={label} pill="rounded-full bg-wine" className="flex w-max gap-1 rounded-full border bg-surface p-1 shadow-card">
        {options.map(({ key, name, count }) => (
          <button
            key={key}
            aria-pressed={value === key}
            onClick={() => onPick(key)}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 sm:px-4 font-medium text-ink-soft transition-colors duration-200 hover:text-ink aria-pressed:bg-wine aria-pressed:text-white group-data-slides/slide:aria-pressed:bg-transparent"
          >
            {name}
            <span className="tabular-nums opacity-80">{count}</span>
          </button>
        ))}
      </Sliding>
    </div>
  );
}
