"use client";

import { useRouter } from "next/navigation";
import { inputStyle } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** The month on screen, and the way to every other month of this client. */
export function MonthPicker({ client, current, months }: { client: string; current: string; months: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <select
      aria-label="Month"
      value={current}
      onChange={(event) => router.push(`/clients/${client}?cycle=${event.target.value}`)}
      className={cn(inputStyle, "mt-1 h-11 cursor-pointer px-3 text-[17px] font-bold sm:w-auto")}
    >
      {months.map((month) => (
        <option key={month.id} value={month.id}>
          {month.name}
        </option>
      ))}
    </select>
  );
}
