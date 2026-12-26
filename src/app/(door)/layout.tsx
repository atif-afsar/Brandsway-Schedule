import { Brand } from "@/components/app/brand";

/** Four weeks ending in a free Sunday: p = posted, a = approved, w = waiting, - = empty. */
const MONTH = "pppppp-" + "ppp-pp-" + "ppapaw-" + "aww-w--";

function MonthPicture() {
  return (
    <div aria-hidden className="grid w-full max-w-md grid-cols-7 gap-2.5">
      {[...MONTH].map((day, index) => (
        <span
          key={index}
          style={{ animationDelay: `${index * 30}ms`, animationFillMode: "backwards" }}
          className={
            "grid aspect-square animate-pop place-items-center rounded-xl " +
            { p: "bg-brand text-white", a: "bg-white/35 text-white", w: "border-2 border-white/60 text-white", "-": "bg-white/8" }[day]
          }
        >
          {day !== "-" && (
            <svg viewBox="0 0 16 16" className="size-1/2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={day === "w" ? "M4 8h7.5M8.5 5l3 3-3 3" : "m3.5 8.5 3 3 6-6.5"} />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}

export default function DoorLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden flex-col justify-between bg-wine p-12 text-white lg:flex xl:p-16">
        <Brand light />
        <MonthPicture />
        <p className="max-w-md text-4xl leading-[1.15] font-bold tracking-tight text-balance">
          Every client&rsquo;s month, clear at a glance.
        </p>
      </aside>
      <main className="flex flex-col bg-surface px-5 py-6 sm:px-10">
        <Brand className="lg:hidden" />
        <div className="mx-auto flex w-full max-w-sm flex-1 animate-page flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
