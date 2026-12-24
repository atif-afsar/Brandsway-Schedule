import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { FormError } from "@/components/app/form-error";
import { Button } from "@/components/ui/button";
import type { DayOrder } from "@/lib/sheet";

/** One thing to settle before importing. It stays in place once answered, so the answer can be changed. */
export function Question({ title, note, open, children }: { title: string; note?: ReactNode; open: boolean; children?: ReactNode }) {
  const Icon = open ? CircleAlert : CircleCheck;
  return (
    <section className="flex gap-3.5 rounded-3xl border bg-surface p-4 sm:p-5">
      <Icon className={`mt-0.5 size-5.5 shrink-0 ${open ? "text-amber" : "text-green"}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <h3 className="text-lg leading-snug font-bold">
          {title}
          {open && <span className="sr-only"> (needs an answer)</span>}
        </h3>
        {note && <p className="text-ink-soft">{note}</p>}
        {children && <div className="mt-3">{children}</div>}
      </div>
    </section>
  );
}
export const Notice = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-3 rounded-2xl bg-blue-wash px-4 py-3 text-[15px]">
    <Info className="mt-0.5 size-5 shrink-0 text-blue" aria-hidden />
    <span className="min-w-0 break-words">{children}</span>
  </p>
);

export function Choices<T extends string>({ name, value, options, onPick }: { name: string; value: T | undefined; options: [T, string][]; onPick: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {options.map(([key, label]) => (
        <label
          key={key}
          className="flex min-h-11 cursor-pointer items-center rounded-xl border bg-surface px-4 py-2 leading-snug font-medium has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
        >
          <input type="radio" className="sr-only" name={name} checked={value === key} onChange={() => onPick(key)} />
          {label}
        </label>
      ))}
    </div>
  );
}

/** Dates such as 05/12/2026 mean different days in different countries, so the person confirms. */
export function DateQuestions({ sample, order, settled, onOrder, years, year, onYear }: {
  sample?: { text: string; dmy: string | null; mdy: string | null };
  order: DayOrder;
  settled: boolean;
  onOrder: (order: DayOrder) => void;
  years?: number[];
  year: number;
  onYear: (year: number) => void;
}) {
  return (
    <>
      {sample && (
        <Question title={`How should “${sample.text}” be read?`} open={!settled}>
          <Choices
            name="Date order"
            value={settled ? order : undefined}
            options={[
              ["dmy", sample.dmy ? `${sample.dmy} (day first)` : "Day first"],
              ["mdy", sample.mdy ? `${sample.mdy} (month first)` : "Month first"],
            ]}
            onPick={onOrder}
          />
        </Question>
      )}
      {years && (
        <Question title="Some dates have no year. Which year are they?" open={false}>
          <Choices name="Year" value={String(year)} options={years.map((item) => [String(item), String(item)])} onPick={(value) => onYear(Number(value))} />
        </Question>
      )}
    </>
  );
}

/** Always in view, so it is clear what is left and what will happen. */
export function ConfirmBar({ left, label, busy, problem, disabled, onConfirm }: { left: number; label: string; busy: boolean; problem?: string; disabled: boolean; onConfirm: () => void }) {
  return (
    <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 mt-6 rounded-2xl border bg-surface p-3 shadow-pop lg:bottom-4">
      <FormError>{problem}</FormError>
      <div className={`flex flex-wrap items-center justify-between gap-3 ${problem ? "mt-3" : ""}`}>
        <p role="status" className="pl-1.5 font-medium text-ink-soft max-sm:w-full">
          {left ? `${left} ${left === 1 ? "thing" : "things"} left to settle` : disabled ? "Nothing to import yet" : "Ready. Everything is saved together, or nothing is."}
        </p>
        <Button className="min-h-12 max-sm:w-full" busy={busy} disabled={disabled || left > 0} onClick={onConfirm}>
          {label}
        </Button>
      </div>
    </div>
  );
}

export function Finished({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section role="status" className="rounded-3xl border bg-surface px-6 py-12 text-center">
      <CircleCheck className="mx-auto size-10 text-green" aria-hidden />
      <h2 className="mt-3 text-2xl font-bold">{title}</h2>
      {note && <p className="mt-1 text-ink-soft">{note}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">{children}</div>
    </section>
  );
}
