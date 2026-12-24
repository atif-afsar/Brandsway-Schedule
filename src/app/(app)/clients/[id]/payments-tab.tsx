"use client";

import { Ellipsis, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ChargeDialog, monthOf, PaymentDialog, VoidDialog } from "@/components/payments/dialogs";
import { Balance, PayBadge } from "@/components/payments/pay-status";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem } from "@/components/ui/menu";
import { formatMoment, longDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { payState, totalDue, type Charge, type Payment } from "@/lib/payments";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

type Props = { charges: Charge[]; payments: Payment[]; owner: boolean; now: string };
type Open = { kind: "add" | "charge"; charge: Charge } | { kind: "edit" | "void"; charge: Charge; payment: Payment };

export function PaymentsTab({ charges, payments, owner, now }: Props) {
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  if (!charges.length) return <p className="rounded-3xl border bg-surface p-8 text-ink-soft">This client has nothing to pay yet.</p>;
  const due = totalDue(charges, now);
  return (
    <div className="space-y-5">
      <p className="text-lg">
        {due ? (
          <>
            <strong className="text-2xl font-bold tabular-nums">{formatMoney(due)}</strong> due in total
          </>
        ) : (
          "Nothing is due."
        )}
      </p>
      {charges.map((charge) => {
        const { status } = payState(charge, now);
        const own = payments.filter((payment) => payment.cycleId === charge.cycleId);
        return (
          <section key={charge.cycleId} aria-label={monthOf(charge)} className="rounded-3xl border bg-surface">
            <div className="p-5 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl leading-snug font-bold">{monthOf(charge)}</h2>
                  {charge.start > now && <p className="text-[15px] text-ink-faint">Next month</p>}
                </div>
                <PayBadge status={status} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-12">
                <div>
                  <dt className="text-sm text-ink-faint">Price</dt>
                  <dd className="font-semibold tabular-nums">{charge.price === null ? "Not set" : formatMoney(charge.price - charge.discount)}</dd>
                  {charge.discount > 0 && charge.price !== null && (
                    <dd className="text-sm text-ink-soft">
                      {formatMoney(charge.price)} less {formatMoney(charge.discount)} discount
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-sm text-ink-faint">Received</dt>
                  <dd className="font-semibold tabular-nums">{formatMoney(charge.received)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-faint">Balance</dt>
                  <dd>
                    <Balance charge={charge} now={now} />
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-faint">Due date</dt>
                  <dd className="font-semibold">{charge.dueDate ? longDay(charge.dueDate) : "Not set"}</dd>
                </div>
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button look={status === "paid" ? "plain" : "primary"} className="max-sm:flex-1" onClick={() => setOpen({ kind: "add", charge })}>
                  <Plus aria-hidden /> Add payment
                </Button>
                <Button look="plain" className="max-sm:flex-1" onClick={() => setOpen({ kind: "charge", charge })}>
                  <Pencil aria-hidden /> {charge.price === null ? "Set price" : "Price or discount"}
                </Button>
              </div>
            </div>
            {own.length > 0 && (
              <ul className="divide-y divide-line border-t">
                {own.map((payment) => (
                  <li key={payment.id} className="flex items-start gap-3 py-3.5 pr-2 pl-5 sm:pl-6">
                    <div className="min-w-0 flex-1">
                      <p className={cn("flex flex-wrap items-baseline gap-x-3", payment.voided && "text-ink-faint")}>
                        <span className={cn("text-lg font-semibold tabular-nums", payment.voided && "line-through")}>{formatMoney(payment.amount)}</span>
                        <span>
                          {text.methods[payment.method]} on {longDay(payment.paidOn)}
                        </span>
                      </p>
                      {payment.voided && (
                        <p className="text-[15px] font-medium text-brand-deep">
                          Voided by {payment.voided.by}, {formatMoment(payment.voided.at)}: {payment.voided.reason}
                        </p>
                      )}
                      <p className="text-[15px] break-words text-ink-faint">
                        {[payment.reference, payment.note, `Recorded by ${payment.by}`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {owner && !payment.voided && (
                      <Menu
                        trigger={
                          <Button look="quiet" size="icon" aria-label={`Options for ${formatMoney(payment.amount)} on ${longDay(payment.paidOn)}`}>
                            <Ellipsis aria-hidden />
                          </Button>
                        }
                      >
                        <MenuItem onSelect={() => setOpen({ kind: "edit", charge, payment })}>Correct payment</MenuItem>
                        <MenuItem danger onSelect={() => setOpen({ kind: "void", charge, payment })}>
                          Void payment
                        </MenuItem>
                      </Menu>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {open?.kind === "add" && <PaymentDialog charge={open.charge} now={now} onClose={close} />}
      {open?.kind === "edit" && <PaymentDialog charge={open.charge} payment={open.payment} now={now} onClose={close} />}
      {open?.kind === "charge" && <ChargeDialog charge={open.charge} onClose={close} />}
      {open?.kind === "void" && <VoidDialog payment={open.payment} onClose={close} />}
    </div>
  );
}
