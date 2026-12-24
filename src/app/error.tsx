"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage() {
  return (
    <main className="grid min-h-[70dvh] place-content-center justify-items-center px-6 text-center">
      <h1 className="text-3xl font-bold tracking-tight">This page didn&rsquo;t load</h1>
      <p className="mt-1 mb-6 text-ink-soft">Something went wrong on our side. Your saved work is safe.</p>
      <Button onClick={() => window.location.reload()}>Reload the page</Button>
    </main>
  );
}
