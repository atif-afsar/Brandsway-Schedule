import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center px-6 text-center">
      <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="mt-1 mb-6 text-ink-soft">The link may be old, or the page has moved.</p>
      <Button asChild>
        <Link href="/">Go to your home page</Link>
      </Button>
    </main>
  );
}
