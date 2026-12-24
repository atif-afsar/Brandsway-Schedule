import type { ReactNode } from "react";

export function PageHeader({ title, note, action }: { title: string; note?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight">{title}</h1>
        {note && <p className="max-w-prose text-ink-soft">{note}</p>}
      </div>
      {action}
    </header>
  );
}
