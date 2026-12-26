import type { ReactNode } from "react";

/** Drawn again for every page, so each one glides in. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="animate-page">{children}</div>;
}
