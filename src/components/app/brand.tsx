import { cn } from "@/lib/utils";

/** Placeholder mark until the real logo file is supplied. */
export function Brand({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className={cn(
          "grid size-9 place-items-center rounded-[10px] text-xl leading-none font-extrabold",
          light ? "bg-white text-brand" : "bg-brand text-white",
        )}
      >
        B
      </span>
      <span className="text-lg leading-none font-bold">
        BrandsWay <span className={light ? "font-normal" : "font-normal text-ink-soft"}>Schedule</span>
      </span>
    </span>
  );
}
