"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { announceChange } from "@/components/app/live";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, SelectField, TextAreaField } from "@/components/ui/field";
import { api } from "@/lib/api";
import { PAYMENT_METHODS } from "@/lib/clients";
import { addDays, longDay, shortDay } from "@/lib/dates";
import { formatMoney, parseMoney } from "@/lib/money";
import { payState, type Charge, type Payment } from "@/lib/payments";
import { text } from "@/lib/text";

export const monthOf = (charge: Pick<Charge, "start" | "end">) => `${shortDay(charge.start)} to ${longDay(addDays(charge.end, -1))}`;
/** Paise to what a person would type. */
export const typed = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));

export function FormDialog({ title, note, form, action, danger, onClose, children }: {
  title: string;
  note?: ReactNode;
  form: ReturnType<typeof useSubmit>;
  action: string;
  danger?: boolean;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={onClose} title={title} description={note}>
      <form onSubmit={form.onSubmit} onChange={form.onChange} noValidate className="mt-6 space-y-5">
        {children}
        <FormError>{form.error}</FormError>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button look="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" look={danger ? "danger" : "primary"} busy={form.busy}>
            {action}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
export function finish(message: string, onClose: () => void) {
  toast.success(message);
  announceChange();
  onClose();
}

/** Adds a payment, or corrects one when it is given. */
export function PaymentDialog({ charge, payment, now, onClose }: { charge: Charge; payment?: Payment; now: string; onClose: () => void }) {
  // Made once per form, so tapping again after a lost connection cannot record the money twice.
  const [id] = useState(() => crypto.randomUUID());
  const { balance } = payState(charge, now);
  const [amount, setAmount] = useState(typed(payment?.amount ?? (balance > 0 ? balance : null)));
  const paise = parseMoney(amount);
  const left = charge.price === null || paise === null ? null : balance + (payment?.amount ?? 0) - paise;
  const form = useSubmit(async (data) => {
    const values = Object.fromEntries(data);
    if (payment) await api("PATCH", `/api/payments/${payment.id}`, { ...values, seen: payment.seen });
    else await api("POST", `/api/cycles/${charge.cycleId}/payments`, { ...values, id });
    finish(payment ? "Payment corrected" : `${formatMoney(paise ?? 0)} recorded`, onClose);
  });
  return (
    <FormDialog
      title={payment ? "Correct payment" : "Add payment"}
      note={`${charge.clientName}, ${monthOf(charge)}`}
      form={form}
      action={payment ? "Save changes" : "Add payment"}
      onClose={onClose}
    >
      <Field
        label="Amount received (₹)"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        error={form.fields.amount}
        hint={left === null ? undefined : left > 0 ? `${formatMoney(left)} will still be due` : left < 0 ? `${formatMoney(-left)} more than is due` : "Pays this month in full"}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Received on" name="paidOn" type="date" max={now} defaultValue={payment?.paidOn ?? now} error={form.fields.paidOn} />
        <SelectField label="Paid by" name="method" defaultValue={payment?.method}>
          {PAYMENT_METHODS.map((method) => (
            <option key={method} value={method}>
              {text.methods[method]}
            </option>
          ))}
        </SelectField>
      </div>
      <Field label="Reference" name="reference" optional maxLength={120} placeholder="UPI or cheque number" defaultValue={payment?.reference ?? ""} error={form.fields.reference} />
      <Field label="Note" name="note" optional maxLength={500} defaultValue={payment?.note ?? ""} error={form.fields.note} />
    </FormDialog>
  );
}

export function ChargeDialog({ charge, onClose }: { charge: Charge; onClose: () => void }) {
  const form = useSubmit(async (data) => {
    await api("POST", `/api/cycles/${charge.cycleId}/charge`, Object.fromEntries(data));
    finish("Changes saved", onClose);
  });
  return (
    <FormDialog title="Price for this month" note={`Only ${monthOf(charge)}. Other months stay the same.`} form={form} action="Save changes" onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (₹)" name="price" inputMode="decimal" autoComplete="off" placeholder="20,000" defaultValue={typed(charge.price)} error={form.fields.price} />
        <Field label="Discount (₹)" name="discount" inputMode="decimal" autoComplete="off" optional defaultValue={charge.discount ? typed(charge.discount) : ""} error={form.fields.discount} />
      </div>
      <Field label="Payment due" name="dueDate" type="date" min={charge.start} defaultValue={charge.dueDate ?? charge.start} error={form.fields.dueDate} />
    </FormDialog>
  );
}

export function VoidDialog({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const form = useSubmit(async (data) => {
    await api("POST", `/api/payments/${payment.id}/void`, Object.fromEntries(data));
    finish("Payment voided", onClose);
  });
  return (
    <FormDialog
      title={`Void ${formatMoney(payment.amount)}?`}
      note="It stops counting towards the balance, but stays in the history. This can't be undone."
      form={form}
      action="Void payment"
      danger
      onClose={onClose}
    >
      <TextAreaField label="Reason" name="reason" rows={3} maxLength={500} error={form.fields.reason} />
    </FormDialog>
  );
}
