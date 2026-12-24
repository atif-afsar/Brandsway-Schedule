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

/** What is left to pay, or what was paid over. */
export function Balance({ charge, now }: { charge: Charge; now: string }) {
  const { status, balance } = payState(charge, now);
  if (status === "unset") return <span className="text-ink-faint">{charge.received ? "" : "Nothing yet"}</span>;
  if (balance < 0) return <span className="font-semibold text-green">{formatMoney(-balance)} extra paid</span>;
  return <span className="font-semibold tabular-nums">{balance ? `${formatMoney(balance)} due` : "Nothing due"}</span>;
}
