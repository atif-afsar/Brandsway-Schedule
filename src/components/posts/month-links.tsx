"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { addMonths, monthName } from "@/lib/dates";

/** Moves between months and keeps the chosen view and filters. */
export function MonthLinks({ month, current }: { month: string; current: string }) {
  const query = useSearchParams();
  const href = (to: string) => {
    const next = new URLSearchParams(query);
    next.set("month", to);
    // One day only makes sense inside its own month.
    next.delete("day");
    return `?${next}`;
  };
  const arrow = (count: number) => (
    <Button asChild look="quiet" size="icon">
      <Link href={href(addMonths(month, count))} aria-label={monthName(addMonths(month, count))}>
        {count < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
      </Link>
    </Button>
  );
  return (
    <div className="flex items-center gap-1 max-sm:w-full">
      <span className="flex items-center rounded-xl border bg-surface max-sm:flex-1 max-sm:justify-between">
        {arrow(-1)}
        <h2 className="min-w-34 text-center text-lg font-bold">{monthName(month)}</h2>
        {arrow(1)}
      </span>
      {month !== current && (
        <Button asChild look="quiet" className="px-3">
          <Link href={href(current)}>This month</Link>
        </Button>
      )}
    </div>
  );
}
