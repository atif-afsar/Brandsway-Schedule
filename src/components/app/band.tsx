import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The month from the sign-in page, faint, as the brand's own pattern. */
const SQUARES = "1101101011110110010111011010";

/** The wine panel at the top of a main page: its title, and the one or two numbers that matter. */
export function Band({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <header className="relative isolate mb-7 overflow-hidden rounded-3xl bg-wine p-5 text-white shadow-lift sm:p-7">
      <div aria-hidden className="absolute -top-4 -right-6 -z-1 grid w-64 rotate-6 grid-cols-7 gap-2 max-sm:opacity-50">
        {[...SQUARES].map((on, index) => (
          <span key={index} className={cn("aspect-square animate-pop rounded-md", on === "1" ? "bg-white/7" : "bg-white/2")} style={{ animationDelay: `${index * 18}ms`, animationFillMode: "backwards" }} />
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          {note && <p className="text-wine-text">{note}</p>}
          <h1 className="text-[2rem] leading-tight font-bold tracking-tight">{title}</h1>
        </div>
        {action}
      </div>
      {children && <div className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">{children}</div>}
    </header>
  );
}

/** One large number, with a bar when it is part of something. */
export function BandMeter({ value, words, share, detail }: { value: ReactNode; words: string; share: number; detail?: ReactNode }) {
  return (
    <div className="flex flex-col justify-end">
      <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
        <strong className="text-3xl leading-none font-bold">{value}</strong>
        <span className="text-wine-text">{words}</span>
      </p>
      <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/15">
        <span className="meter bg-white" style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
      </div>
      {detail && <div className="mt-2.5 min-h-7 text-[15px] text-wine-text tabular-nums">{detail}</div>}
    </div>
  );
}
