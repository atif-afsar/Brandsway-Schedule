import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonStyle = cva(
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-4.5 [&_svg]:shrink-0",
  {
    variants: {
      look: {
        primary: "bg-ink text-white hover:bg-ink-soft",
        plain: "border border-line bg-surface text-ink hover:bg-sunken",
        quiet: "text-ink-soft hover:bg-ink/6 hover:text-ink",
        danger: "bg-brand text-white hover:bg-brand-deep",
        whatsapp: "bg-green text-white hover:bg-green/90",
      },
      size: { normal: "", icon: "w-11 px-0" },
    },
    defaultVariants: { look: "primary", size: "normal" },
  },
);

type Props = ComponentProps<"button"> & VariantProps<typeof buttonStyle> & { asChild?: boolean; busy?: boolean };

export function Button({ className, look, size, asChild, busy, children, disabled, type = "button", ...props }: Props) {
  const classes = cn(buttonStyle({ look, size }), className);
  if (asChild)
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  return (
    <button type={type} className={classes} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
