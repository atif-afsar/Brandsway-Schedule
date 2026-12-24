"use client";

import { DropdownMenu } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Menu({ trigger, children, side }: { trigger: ReactNode; children: ReactNode; side?: "top" | "bottom" }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={side}
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-30 min-w-56 animate-fade rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ className, danger, ...props }: ComponentProps<typeof DropdownMenu.Item> & { danger?: boolean }) {
  return (
    <DropdownMenu.Item
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium outline-none data-highlighted:bg-ground [&_svg]:size-4.5",
        danger && "text-brand-deep data-highlighted:bg-brand-wash",
        className,
      )}
      {...props}
    />
  );
}
