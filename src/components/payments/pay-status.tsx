import { CircleAlert, CircleCheck, CircleDashed, CircleDot, CircleHelp } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { payState, type Charge, type PayStatus } from "@/lib/payments";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const LOOK = {
  overdue: ["bg-brand-wash text-brand-deep", CircleAlert],
  part: ["bg-amber-wash text-amber", CircleDot],
  due: ["bg-blue-wash text-blue", CircleDashed],
  unset: ["bg-ground text-ink-soft", CircleHelp],
  paid: ["bg-green-wash text-green", CircleCheck],
} as const satisfies Record<PayStatus, readonly [string, unknown]>;

export function PayBadge({ status }: { status: PayStatus }) {
  const [style, Icon] = LOOK[status];
  return (
    <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap", style)}>
      <Icon className="size-4" aria-hidden />
      {text.payStatus[status]}
    </span>
  );
}

/** How much of the month's price has come in. `adding` shows a payment that is being typed. */
export function PaidBar({ charge, adding = 0 }: { charge: Pick<Charge, "price" | "discount" | "received">; adding?: number }) {
  if (charge.price === null) return charge.received ? <span className="text-ink-soft">{formatMoney(charge.received)} received</span> : null;
  const price = charge.price - charge.discount;
  const share = (paise: number) => (price > 0 ? Math.min(100, (paise / price) * 100) : 100);
  const before = share(charge.received);
  const received = charge.received + adding;
  return (
    <div className="leading-snug">
      <p className="flex items-baseline justify-between gap-3 text-[15px] text-ink-soft tabular-nums">
        <span>
          <strong className="text-base font-semibold text-ink">{formatMoney(received)}</strong> of {formatMoney(price)} received
        </span>
        <span className="text-sm font-semibold">{Math.floor(share(received))}%</span>
      </p>
      <div aria-hidden className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-ink/10">
        <span className={cn("meter rounded-none bg-green", adding > 0 && "opacity-50")} style={{ width: `${before}%` }} />
        {adding > 0 && <span className="meter rounded-none bg-green" style={{ width: `${share(received) - before}%` }} />}
      </div>
    </div>
  );
}

/** What is left to pay, or what was paid over. */
export function Balance({ charge, now }: { charge: Charge; now: string }) {
  const { status, balance } = payState(charge, now);
  if (status === "unset") return <span className="text-ink-faint">{charge.received ? "" : "Nothing yet"}</span>;
  if (balance < 0) return <span className="font-semibold text-green">{formatMoney(-balance)} extra paid</span>;
  return <span className="font-semibold tabular-nums">{balance ? `${formatMoney(balance)} due` : "Nothing due"}</span>;
}
