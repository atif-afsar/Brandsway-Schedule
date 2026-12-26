import { cn, initials } from "@/lib/utils";

const TILES = ["bg-[#1d5fc4]", "bg-[#6b41c4]", "bg-[#0f766e]", "bg-[#a34a00]", "bg-[#a82a6d]", "bg-[#16734a]", "bg-[#3f46b8]", "bg-[#0b6785]", "bg-[#7a5a00]", "bg-[#86398f]"];
/** Every client keeps one colour on every screen, so the eye finds them faster than by reading. */
export function clientColour(name: string) {
  // The starting number was picked because it spreads names well over the colours.
  let hash = 409;
  for (const letter of name.toLowerCase()) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return TILES[((hash ^ (hash >>> 13)) >>> 0) % TILES.length];
}

export function ClientLogo({ name, logo, className }: { name: string; logo: string | null; className?: string }) {
  const shape = cn("size-11 shrink-0 rounded-xl", className);
  // Private pictures go through our own permission check, so the image optimiser cannot fetch them.
  // eslint-disable-next-line @next/next/no-img-element
  if (logo) return <img src={logo} alt="" className={cn(shape, "border bg-white object-contain")} />;
  return (
    <span aria-hidden className={cn("grid place-items-center text-sm font-bold text-white", shape, clientColour(name))}>
      {initials(name)}
    </span>
  );
}
