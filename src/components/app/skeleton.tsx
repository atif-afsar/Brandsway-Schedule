const block = "animate-shimmer rounded-lg bg-ink/8";

/** The shape of a page while its data loads, so a tap answers at once. */
export function Skeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div aria-hidden>
        <div className={`${block} h-9 w-48`} />
        <div className={`${block} mt-3 h-5 w-32`} />
        <div className="card mt-7 divide-y divide-line">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 p-5">
              <div className={`${block} size-11`} />
              <div className={`${block} h-5 w-2/5`} />
              <div className={`${block} ml-auto h-5 w-1/5`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
