import { cn, initials } from "@/lib/utils";

export function ClientLogo({ name, logo, className }: { name: string; logo: string | null; className?: string }) {
  const shape = cn("size-11 shrink-0 rounded-xl border", className);
  // Private pictures go through our own permission check, so the image optimiser cannot fetch them.
  // eslint-disable-next-line @next/next/no-img-element
  if (logo) return <img src={logo} alt="" className={cn(shape, "bg-white object-contain")} />;
  return (
    <span aria-hidden className={cn(shape, "grid place-items-center bg-ground text-sm font-bold text-ink-soft")}>
      {initials(name)}
    </span>
  );
}
