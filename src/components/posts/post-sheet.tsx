"use client";

import { Maximize2, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Dialog as Radix } from "radix-ui";
import { useRef } from "react";
import { ClientLogo } from "@/components/clients/client-logo";
import { Button } from "@/components/ui/button";
import type { Person, PostRow } from "@/lib/posts";
import { PostPanel } from "./post-panel";
import { titleOf } from "./title";

/** Keeps the open post in the address, so the phone's back button closes it. */
export function useOpenPost() {
  const id = useSearchParams().get("post");
  const pushed = useRef(false);
  const change = (next: string | null) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("post", next);
    else url.searchParams.delete("post");
    return url;
  };
  return {
    id,
    open: (post: PostRow) => {
      pushed.current = true;
      window.history.pushState(null, "", change(post.id));
    },
    close: () => {
      if (pushed.current) window.history.back();
      else window.history.replaceState(null, "", change(null));
      pushed.current = false;
    },
  };
}

type Props = { id: string | null; row?: PostRow; onClose: () => void; manages: boolean; people: Person[]; now: string };

/** The post beside the list on laptops, and over the whole screen on phones. */
export function PostSheet({ id, row, onClose, manages, people, now }: Props) {
  if (!id) return null;
  return (
    <Radix.Root open onOpenChange={onClose}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 animate-fade bg-ink/50 backdrop-blur-[3px]" />
        <Radix.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // Start at the top instead of opening the keyboard on phones.
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          className="fixed inset-y-0 right-0 z-40 flex w-full animate-side flex-col bg-surface shadow-pop focus:outline-none sm:max-w-xl"
        >
          <header className="flex items-start gap-3 border-b py-3 pr-2 pl-4 sm:pl-6">
            {row && <ClientLogo name={row.clientName} logo={row.clientLogo} />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] text-ink-soft">{row?.clientName}</p>
              <Radix.Title className="line-clamp-2 text-xl leading-tight font-bold">{row ? titleOf(row) : "Post"}</Radix.Title>
            </div>
            <Button asChild look="quiet" size="icon">
              <Link href={`/posts/${id}`} aria-label="Open as a full page">
                <Maximize2 aria-hidden />
              </Link>
            </Button>
            <Radix.Close asChild>
              <Button look="quiet" size="icon" aria-label="Close">
                <X aria-hidden />
              </Button>
            </Radix.Close>
          </header>
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
            <PostPanel key={id} id={id} manages={manages} people={people} now={now} />
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
