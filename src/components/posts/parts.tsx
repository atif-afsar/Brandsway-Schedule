"use client";

import { ChevronDown, CircleAlert, Clock } from "lucide-react";
import { useRef } from "react";
import { StatusBadge } from "@/components/app/status-badge";
import { TYPE_ICON } from "@/components/clients/post-type";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem } from "@/components/ui/menu";
import type { PostType } from "@/lib/cycles";
import { addDays, dayName, daysBetween, today } from "@/lib/dates";
import { canMove, flagOf, nextStep, type PostRow } from "@/lib/posts";
import { POST_STATUSES } from "@/lib/status";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { titleOf } from "./title";
import type { PostActions } from "./use-posts";

export function TypeMark({ type, className }: { type: PostType; className?: string }) {
  const Icon = TYPE_ICON[type];
  return (
    <>
      <Icon className={cn("size-4.5 shrink-0 text-ink-faint", className)} aria-hidden />
      <span className="sr-only">{text.postTypes[type].one}</span>
    </>
  );
}

export function Flag({ post, now }: { post: PostRow; now: string }) {
  const flag = flagOf(post, now);
  if (!flag) return null;
  const days = daysBetween(post.date, now);
  const Icon = flag === "waiting" ? Clock : CircleAlert;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap",
        flag === "late" ? "text-brand-deep" : "text-amber",
      )}
    >
      <Icon className="size-4" aria-hidden />
      {flag === "late" ? `${days} ${days === 1 ? "day" : "days"} late` : text.flags[flag]}
    </span>
  );
}

/** The one-tap move to the next status. */
export function StepButton({ post, manages, actions, className }: { post: PostRow; manages: boolean; actions: PostActions; className?: string }) {
  const step = nextStep(post, manages, today());
  if (!step) return null;
  return (
    <Button look="plain" className={cn("px-3.5 text-[15px]", className)} aria-label={`${step.label}: ${titleOf(post)}`} onClick={() => actions.move(post, step.to)}>
      {step.label}
    </Button>
  );
}

/** The current status. Opens every status this person may choose. */
export function StatusMenu({ post, manages, actions }: { post: PostRow; manages: boolean; actions: PostActions }) {
  // A creator has at most one move, and its button is already on the card.
  if (!manages)
    return (
      <span className="inline-flex min-h-11 items-center">
        <StatusBadge status={post.status} />
      </span>
    );
  const choices = POST_STATUSES.filter((to) => canMove(post.status, to, manages));
  return (
    <Menu
      align="start"
      trigger={
        <button className="group inline-flex min-h-11 items-center gap-0.5 rounded-full" aria-label={`Status: ${text.status[post.status]}. Change`}>
          <StatusBadge status={post.status} />
          <ChevronDown className="size-4 text-ink-faint group-hover:text-ink" aria-hidden />
        </button>
      }
    >
      {choices.map((to) => (
        <MenuItem key={to} onSelect={() => actions.move(post, to)}>
          <StatusBadge status={to} />
        </MenuItem>
      ))}
    </Menu>
  );
}

/** Shows "Thu 24 Dec" and opens the device's own date picker. */
export function DateButton({ value, label, empty = "Add date", min, before, onPick, className }: {
  value: string | null;
  label: string;
  empty?: string;
  min?: string;
  /** The first day that cannot be chosen. */
  before?: string;
  onPick: (date: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={() => input.current?.showPicker()}
        aria-label={`${label}: ${value ? dayName(value) : empty}. Change`}
        className={cn("min-h-11 rounded-lg px-2 text-left font-medium whitespace-nowrap hover:bg-ground", !value && "font-normal text-ink-faint", className)}
      >
        {value ? dayName(value) : empty}
      </button>
      <input
        ref={input}
        key={value}
        type="date"
        defaultValue={value ?? ""}
        min={min}
        max={before && addDays(before, -1)}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0"
        onChange={(event) => {
          // Phones report every turn of the date wheel, so wait for it to settle.
          const picked = event.target.value;
          clearTimeout(timer.current);
          if (picked && picked !== value) timer.current = setTimeout(() => onPick(picked), 500);
        }}
      />
    </span>
  );
}
