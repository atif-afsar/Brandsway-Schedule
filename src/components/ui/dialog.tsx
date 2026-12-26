"use client";

import { X } from "lucide-react";
import { Dialog as Radix } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "./button";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
};

/** A centred window on laptops and a bottom sheet on phones. */
export function Dialog({ open, onOpenChange, title, description, children }: Props) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-50 grid animate-fade items-end overflow-y-auto bg-ink/50 backdrop-blur-[3px] sm:place-items-center sm:p-6">
          <Radix.Content
            className="relative z-50 max-h-[92dvh] w-full animate-sheet overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-pop focus:outline-none sm:max-h-none sm:max-w-lg sm:animate-pop sm:rounded-3xl sm:p-7"
            {...(description ? {} : { "aria-describedby": undefined })}
          >
            <Radix.Title className="pr-12 text-2xl leading-tight font-bold">{title}</Radix.Title>
            {description && <Radix.Description className="mt-1.5 text-ink-soft">{description}</Radix.Description>}
            <Radix.Close asChild>
              <Button look="quiet" size="icon" aria-label="Close" className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5">
                <X aria-hidden />
              </Button>
            </Radix.Close>
            {children}
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}
