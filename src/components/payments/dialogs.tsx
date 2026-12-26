"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { announceChange } from "@/components/app/live";
import { useSubmit } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, SelectField, TextAreaField } from "@/components/ui/field";
import { api, ApiError } from "@/lib/api";
import { PAYMENT_METHODS } from "@/lib/clients";
import { addDays, longDay, shortDay } from "@/lib/dates";
import { formatMoney, parseMoney } from "@/lib/money";
import { PARTS, partOf, payState, type Charge, type Payment } from "@/lib/payments";
import { text } from "@/lib/text";
import { PaidBar } from "./pay-status";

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
      <form onSubmit={form.onSubmit} onChange={form.onChange} noValidate className="mt-5 space-y-4.5">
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

type Option = { key: string; label: string; detail: string };

/** Large buttons for how much was paid. One tap instead of working out a percentage. */
function HowMuch({ title, options, value, onPick }: { title: string; options: Option[]; value: string; onPick: (key: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-semibold">{title}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map(({ key, label, detail }) => (
          <label
            key={key}
            className="relative flex min-h-15 cursor-pointer flex-col justify-center rounded-xl border border-line px-3.5 py-2 leading-snug transition duration-200 ease-out select-none max-sm:last:odd:col-span-2 sm:[&:last-child:nth-child(3n+2)]:col-span-2 hover:border-line-strong active:scale-[0.97] has-checked:border-brand has-checked:bg-brand-wash has-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <input type="radio" name="part" value={key} checked={value === key} onChange={() => onPick(key)} className="absolute size-px appearance-none opacity-0" />
            <span className="font-semibold">{label}</span>
            <span className="text-sm text-ink-soft tabular-nums">{detail}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function WhenAndHow({ payment, now, error }: { payment?: Payment; now: string; error?: string }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Received on" name="paidOn" type="date" max={now} defaultValue={payment?.paidOn ?? now} error={error} />
      <SelectField label="Paid by" name="method" defaultValue={payment?.method}>
        {PAYMENT_METHODS.map((method) => (
          <option key={method} value={method}>
            {text.methods[method]}
          </option>
        ))}
      </SelectField>
    </div>
  );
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
  // Clients often pay in parts, so the usual parts are one tap. Correcting an old payment only needs its amount.
  const price = (charge.price ?? 0) - charge.discount;
  const parts = [
    { key: "full", label: charge.received ? "All the rest" : "Full amount", paise: balance },
    ...PARTS.map((percent) => ({ key: String(percent), label: `${percent}%`, paise: partOf(price, percent) })).filter((part) => part.paise > 0 && part.paise < balance),
  ];
  return (
    <FormDialog
      title={payment ? "Correct payment" : "Add payment"}
      note={`${charge.clientName}, ${monthOf(charge)}`}
      form={form}
      action={payment ? "Save changes" : "Add payment"}
      onClose={onClose}
    >
      {charge.price !== null && !payment && <PaidBar charge={charge} adding={paise ?? 0} />}
      {!payment && balance > 0 && (
        <HowMuch
          title="How much did they pay?"
          options={[...parts.map((part) => ({ ...part, detail: formatMoney(part.paise) })), { key: "other", label: "Other amount", detail: "Type it below" }]}
          value={parts.find((part) => part.paise === paise)?.key ?? "other"}
          onPick={(key) => {
            const part = parts.find((item) => item.key === key);
            setAmount(part ? typed(part.paise) : "");
            if (!part) document.getElementsByName("amount")[0]?.focus();
          }}
        />
      )}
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
      <WhenAndHow payment={payment} now={now} error={form.fields.paidOn} />
      <details open={Boolean(payment?.reference || payment?.note) || undefined}>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-lg font-medium text-ink-soft hover:text-ink">Add a reference or note</summary>
        <div className="mt-2 animate-open space-y-5">
          <Field label="Reference" name="reference" optional maxLength={120} placeholder="UPI or cheque number" defaultValue={payment?.reference ?? ""} error={form.fields.reference} />
          <Field label="Note" name="note" optional maxLength={500} defaultValue={payment?.note ?? ""} error={form.fields.note} />
        </div>
      </details>
    </FormDialog>
  );
}

/** The price of one month, and the money that came in with it, such as 50% in advance. */
export function ChargeDialog({ charge, now, onClose }: { charge: Charge; now: string; onClose: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [price, setPrice] = useState(typed(charge.price));
  const [discount, setDiscount] = useState(charge.discount ? typed(charge.discount) : "");
  const [part, setPart] = useState("none");
  const [other, setOther] = useState("");

  const asked = parseMoney(price);
  const off = discount.trim() ? parseMoney(discount) : 0;
  const net = asked === null || off === null || off > asked ? null : asked - off;
  const share = (percent: number) => (net === null ? null : partOf(net, percent));
  const paise = part === "none" ? 0 : part === "other" ? parseMoney(other) : share(Number(part));
  const say = (percent: number) => (net === null ? "of the price" : formatMoney(share(percent)!));
  const first = charge.received === 0;

  const form = useSubmit(async (data) => {
    const { price, discount, dueDate, paidOn, method } = Object.fromEntries(data);
    if (part !== "none" && asked === null) throw new ApiError("CHECK_FIELDS", { price: "Enter the price first" });
    if (part === "other" && !paise) throw new ApiError("CHECK_FIELDS", { advance: "Enter an amount, like 5,000" });
    const advance = part === "none" ? undefined : { id, amount: typed(paise), paidOn, method };
    await api("POST", `/api/cycles/${charge.cycleId}/charge`, { price, discount, dueDate, advance });
    finish(advance ? `Price saved, ${formatMoney(paise ?? 0)} recorded` : "Price saved", onClose);
  });
  return (
    <FormDialog title="Price for this month" note={`${charge.clientName}, ${monthOf(charge)}`} form={form} action="Save" onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (₹)" name="price" inputMode="decimal" autoComplete="off" placeholder="20,000" value={price} onChange={(event) => setPrice(event.target.value)} error={form.fields.price} />
        <Field label="Discount (₹)" name="discount" inputMode="decimal" autoComplete="off" optional value={discount} onChange={(event) => setDiscount(event.target.value)} error={form.fields.discount} />
      </div>
      {first && (
        <HowMuch
          title="Paid so far"
          options={[
            { key: "none", label: "Nothing yet", detail: "Pays later" },
            ...PARTS.map((percent) => ({ key: String(percent), label: `${percent}% advance`, detail: say(percent) })),
            { key: "100", label: "Full amount", detail: say(100) },
            { key: "other", label: "Other amount", detail: "Type it" },
          ]}
          value={part}
          onPick={setPart}
        />
      )}
      {first && part !== "none" && (
        <div className="animate-open space-y-4.5">
          {part === "other" && (
            <Field label="Amount received (₹)" name="advance" inputMode="decimal" autoComplete="off" autoFocus value={other} onChange={(event) => setOther(event.target.value)} error={form.fields.advance} />
          )}
          <WhenAndHow now={now} error={part === "other" ? undefined : form.fields.advance} />
        </div>
      )}
      {net !== null && (!first || part !== "none") && (
        <div>
          <PaidBar charge={{ price: asked, discount: off ?? 0, received: charge.received }} adding={paise ?? 0} />
          <p className="mt-1.5 text-[15px] font-medium tabular-nums">
            {net - charge.received - (paise ?? 0) > 0 ? `${formatMoney(net - charge.received - (paise ?? 0))} still due` : "Nothing left to pay"}
          </p>
        </div>
      )}
      <Field label={part === "none" && first ? "Payment due" : "Rest due by"} name="dueDate" type="date" min={charge.start} defaultValue={charge.dueDate ?? charge.start} error={form.fields.dueDate} />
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
