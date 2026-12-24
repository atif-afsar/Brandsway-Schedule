"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { packageTotal, POST_TYPES, type Package, type PostType } from "@/lib/cycles";
import { text } from "@/lib/text";
import { TYPE_ICON } from "./post-type";

export function PackageEditor({ value, onChange }: { value: Package; onChange: (value: Package) => void }) {
  const set = (type: PostType, count: number) => onChange({ ...value, [type]: Math.min(200, Math.max(0, count || 0)) });
  const total = packageTotal(value);
  return (
    <div>
      <ul className="divide-y divide-line rounded-2xl border">
        {POST_TYPES.map((type) => {
          const Icon = TYPE_ICON[type];
          const count = value[type] ?? 0;
          const name = text.postTypes[type].many;
          return (
            <li key={type} className="flex items-center gap-1 py-2 pr-1.5 pl-3 sm:gap-3 sm:pl-4">
              <Icon className="size-5 text-ink-faint" aria-hidden />
              <label htmlFor={`count-${type}`} className="ml-1.5 min-w-0 flex-1 font-semibold sm:ml-0">
                {name}
              </label>
              <Button look="quiet" size="icon" aria-label={`One fewer: ${name}`} disabled={!count} onClick={() => set(type, count - 1)}>
                <Minus aria-hidden />
              </Button>
              <input
                id={`count-${type}`}
                inputMode="numeric"
                value={count}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => set(type, Number(event.target.value.replace(/\D/g, "").slice(0, 3)))}
                className="h-11 w-12 rounded-lg text-center text-lg font-bold tabular-nums hover:bg-ground"
              />
              <Button look="quiet" size="icon" aria-label={`One more: ${name}`} disabled={count >= 200} onClick={() => set(type, count + 1)}>
                <Plus aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="mt-3 text-ink-soft">
        <strong className="text-ink">{total}</strong> {total === 1 ? "post" : "posts"} every month
      </p>
    </div>
  );
}
