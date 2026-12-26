import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonStyle = cva(
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold whitespace-nowrap transition duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-4.5 [&_svg]:shrink-0",
  {
    variants: {
      look: {
        primary: "bg-brand text-white shadow-[0_1px_2px_rgb(160_12_32/0.35),0_4px_12px_rgb(215_19_42/0.18)] hover:bg-brand-deep",
        plain: "border border-line bg-surface text-ink shadow-[0_1px_2px_rgb(61_10_22/0.05)] hover:border-line-strong hover:bg-sunken",
        onWine: "bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white",
        quiet: "text-ink-soft hover:bg-ink/6 hover:text-ink",
        danger: "bg-brand-deep text-white hover:bg-wine-soft",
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
