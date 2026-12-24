"use client";

import { ArrowLeft, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { without } from "@/components/app/form";
import { FormError } from "@/components/app/form-error";
import { PackageEditor } from "@/components/clients/package-editor";
import { emptyProfile, ProfileFields } from "@/components/clients/profile-fields";
import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/field";
import { api, ApiError, messageOf } from "@/lib/api";
import { billingSchema, datesSchema, packageSchema, PAYMENT_METHODS, profileSchema } from "@/lib/clients";
import { cycleEnd, packageTotal, type Package } from "@/lib/cycles";
import { addDays, isDate, longDay } from "@/lib/dates";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

function problemsIn(schema: z.ZodType, value: unknown): Record<string, string> {
  const result = schema.safeParse(value);
  const found: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) found[String(issue.path[0] ?? "form")] ??= issue.message;
  return found;
}
/** Everything else sits under "More details", which opens by itself when something in it is wrong. */
const ALWAYS_SHOWN = ["name", "package", "startDate", "price", "form"];

/** One screen, four answers. The rest is optional and can be added on any later day. */
export function NewClient({ money, now }: { money: boolean; now: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);

  const [profile, setProfile] = useState(emptyProfile);
  const [logo, setLogo] = useState<File | null>(null);
  const [pack, setPack] = useState<Package>({ post: 8, reel: 4, carousel: 1 });
  const [startDate, setStart] = useState(now);
  const [customEnd, setEnd] = useState<string>();
  const [billing, setBilling] = useState({ price: "", advance: "", advanceMethod: "upi" });
  const [customDue, setDue] = useState<string>();
  const [customPaid, setPaid] = useState<string>();

  const endDate = customEnd ?? (isDate(startDate) ? cycleEnd(startDate) : "");
  const bill = { ...billing, dueDate: customDue ?? startDate, advanceDate: customPaid ?? now };
  const dates = { startDate, endDate };
  const datesOk = datesSchema.safeParse(dates).success;

  function check(): Record<string, string> {
    const inPackage = Object.values(problemsIn(packageSchema, pack))[0];
    return {
      ...problemsIn(profileSchema, profile),
      ...(inPackage && { package: inPackage }),
      ...(datesOk && endDate <= now ? { endDate: text.errors.CYCLE_ENDED } : problemsIn(datesSchema, dates)),
      ...(money && (datesOk && bill.dueDate < startDate ? { dueDate: "Choose a date on or after the start" } : problemsIn(billingSchema, bill))),
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const show = (found: Record<string, string>) => {
      setErrors(found);
      if (Object.keys(found).some((name) => !ALWAYS_SHOWN.includes(name))) setMore(true);
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
    };
    const found = check();
    if (Object.keys(found).length) return show(found);
    setErrors({});
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("POST", "/api/clients", {
        profile,
        package: pack,
        dates,
        billing: money ? bill : null,
      });
      if (logo) {
        await api("POST", `/api/clients/${id}/logo`, logo).catch((error) =>
          toast.error(`The client was added, but not the logo. ${messageOf(error)}`),
        );
      }
      toast.success(`${profile.name.trim()} added. ${packageTotal(pack)} empty posts are in the calendar.`);
      router.push(`/clients/${id}`);
      router.refresh();
    } catch (error) {
      setBusy(false);
      show(error instanceof ApiError && error.code === "CLIENT_EXISTS" ? { name: error.message } : { form: messageOf(error) });
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/clients" className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4.5" aria-hidden /> Clients
      </Link>
      <h1 className="mt-1 mb-5 text-[2rem] leading-tight font-bold tracking-tight">Add client</h1>
      <form onSubmit={onSubmit} onChange={(event) => setErrors((all) => without(all, event))} noValidate className="space-y-6 rounded-3xl border bg-surface p-5 sm:p-8">
        <Field
          label="Client name"
          name="name"
          autoComplete="off"
          value={profile.name}
          error={errors.name}
          onChange={(event) => setProfile({ ...profile, name: event.target.value })}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="First day"
            type="date"
            name="startDate"
            value={startDate}
            error={errors.startDate}
            onChange={(event) => (setStart(event.target.value), setEnd(undefined))}
          />
          {money && (
            <Field
              label="Price a month (₹)"
              name="price"
              inputMode="decimal"
              placeholder="20,000"
              optional
              value={billing.price}
              error={errors.price}
              onChange={(event) => setBilling({ ...billing, price: event.target.value })}
            />
          )}
        </div>
        <fieldset>
          <legend className="mb-2 text-[15px] font-semibold">What do they get each month?</legend>
          <PackageEditor value={pack} onChange={(next) => (setPack(next), setErrors((all) => ({ ...all, package: "" })))} />
          <FormError>{errors.package}</FormError>
        </fieldset>

        <div className="border-t pt-3">
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left">
            <span>
              <span className="block font-semibold">More details</span>
              <span className="block text-[15px] text-ink-faint">Logo, contact, WhatsApp group{money && ", advance"}. You can add these later.</span>
            </span>
            <ChevronDown className={cn("size-5 shrink-0 text-ink-faint transition-transform", more && "rotate-180")} aria-hidden />
          </button>
          {more && (
            <div className="mt-5 space-y-5">
              <ProfileFields value={profile} onChange={setProfile} errors={errors} logo={logo} onLogo={setLogo} nameless />
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Renewal date"
                  type="date"
                  value={endDate}
                  min={startDate}
                  name="endDate"
                  error={errors.endDate}
                  onChange={(event) => setEnd(event.target.value)}
                />
                {money && (
                  <Field
                    label="Payment due"
                    type="date"
                    value={bill.dueDate}
                    min={startDate}
                    name="dueDate"
                    error={errors.dueDate}
                    onChange={(event) => setDue(event.target.value)}
                  />
                )}
              </div>
              {money && (
                <Field
                  label="Advance received (₹)"
                  optional
                  inputMode="decimal"
                  placeholder="10,000"
                  value={billing.advance}
                  name="advance"
                  error={errors.advance}
                  onChange={(event) => setBilling({ ...billing, advance: event.target.value })}
                />
              )}
              {money && billing.advance.trim() && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="Received on"
                    type="date"
                    value={bill.advanceDate}
                    max={now}
                    name="advanceDate"
                    error={errors.advanceDate}
                    onChange={(event) => setPaid(event.target.value)}
                  />
                  <SelectField label="Paid by" value={billing.advanceMethod} onChange={(event) => setBilling({ ...billing, advanceMethod: event.target.value })}>
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {text.methods[method]}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
            </div>
          )}
        </div>

        <FormError>{errors.form}</FormError>
        <div>
          <Button type="submit" busy={busy} className="w-full">
            Add client
          </Button>
          {datesOk && (
            <p className="mt-3 text-center text-[15px] text-ink-faint">
              The calendar from {longDay(startDate)} to {longDay(addDays(endDate, -1))} is made for you.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
