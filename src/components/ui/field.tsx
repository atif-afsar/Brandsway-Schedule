"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const inputStyle =
  "h-12 w-full rounded-xl border border-line-strong/60 bg-surface px-3.5 text-base text-ink transition-colors placeholder:text-ink-faint hover:border-line-strong focus:border-brand focus:outline-3 focus:outline-offset-0 focus:outline-brand/15 aria-invalid:border-brand";

type Props = ComponentProps<"input"> & { label: string; hint?: string; error?: string; optional?: boolean };

export function Field({ label, hint, error, optional, className, type, ...props }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === "password";
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-[15px] font-semibold">
        {label}
        {optional && <span className="text-sm font-normal text-ink-faint">Optional</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          type={secret && shown ? "text" : type}
          className={cn(inputStyle, secret && "pr-12")}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          {...props}
        />
        {secret && (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-ink-faint hover:text-ink"
          >
            {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={cn("mt-1.5 text-sm", error ? "font-medium text-brand-deep" : "text-ink-faint")}>
          {note}
        </p>
      )}
    </div>
  );
}

export function SelectField({ label, children, className, ...props }: ComponentProps<"select"> & { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold">
        {label}
      </label>
      <select id={id} className={inputStyle} {...props}>
        {children}
      </select>
    </div>
  );
}

export function TextAreaField({ label, hint, error, className, ...props }: ComponentProps<"textarea"> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        className={cn(inputStyle, "h-auto py-3 leading-relaxed")}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        {...props}
      />
      {note && (
        <p id={`${id}-note`} className={cn("mt-1.5 text-sm", error ? "font-medium text-brand-deep" : "text-ink-faint")}>
          {note}
        </p>
      )}
    </div>
  );
}
