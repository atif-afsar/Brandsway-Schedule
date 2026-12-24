import { ROLES, type Role } from "@/lib/roles";
import { text } from "@/lib/text";
import { cn, initials } from "@/lib/utils";

const TINTS = ["bg-blue-wash text-blue", "bg-violet-wash text-violet", "bg-amber-wash text-amber", "bg-green-wash text-green"];

export function Avatar({ name, className }: { name: string; className?: string }) {
  const tint = TINTS[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TINTS.length];
  return (
    <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold", tint, className)}>
      {initials(name)}
    </span>
  );
}

export const roleNames = (roles: readonly Role[]) =>
  ROLES.filter((role) => roles.includes(role))
    .map((role) => text.roles[role].name)
    .join(", ");
