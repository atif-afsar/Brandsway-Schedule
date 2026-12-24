"use client";

import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { without } from "@/components/app/form";
import { FormError } from "@/components/app/form-error";
import { CycleCalendar } from "@/components/clients/cycle-calendar";
import { PackageEditor } from "@/components/clients/package-editor";
import { PackageList } from "@/components/clients/post-type";
import { emptyProfile, ProfileFields } from "@/components/clients/profile-fields";
import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/field";
import { api, ApiError, messageOf } from "@/lib/api";
import { billingSchema, datesSchema, packageSchema, PAYMENT_METHODS, profileSchema } from "@/lib/clients";
import { cycleEnd, packageTotal, spreadSlots, type Package } from "@/lib/cycles";
import { addDays, isDate, longDay } from "@/lib/dates";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

function problemsIn(schema: z.ZodType, value: unknown): Record<string, string> {
  const result = schema.safeParse(value);
  const found: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) found[String(issue.path[0] ?? "form")] ??= issue.message;
  return found;
}

export function NewClient({ money, now }: { money: boolean; now: string }) {
  const router = useRouter();
  const top = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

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
  const slots = datesOk ? spreadSlots(pack, startDate, endDate, now) : [];

  const steps = [
    { name: "Client", title: "Who is the client?", check: () => problemsIn(profileSchema, profile) },
    { name: "Package", title: "What do they get each month?", check: () => problemsIn(packageSchema, pack) },
    {
      name: "Dates",
      title: "When does their month run?",
      check: () => (datesOk && endDate <= now ? { endDate: text.errors.CYCLE_ENDED } : problemsIn(datesSchema, dates)),
    },
    ...(money
      ? [
          {
            name: "Price",
            title: "What do they pay?",
            check: () =>
              bill.dueDate < startDate ? { dueDate: "Choose a date on or after the start" } : problemsIn(billingSchema, bill),
          },
        ]
      : []),
  ];
  const last = step === steps.length - 1;

  function goTo(next: number) {
    setErrors({});
    setStep(next);
    // Tells screen readers and phones that the page has moved on.
    requestAnimationFrame(() => top.current?.focus());
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const found = steps[step].check();
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    if (!last) return goTo(step + 1);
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
      toast.success(`${profile.name.trim()} added with ${packageTotal(pack)} post slots`);
      router.push(`/clients/${id}`);
      router.refresh();
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.code === "CLIENT_EXISTS") {
        goTo(0);
        setErrors({ name: error.message });
      } else setErrors({ form: messageOf(error) });
    }
  }

  const calendar = datesOk && (
    <>
      <CycleCalendar start={startDate} end={endDate} slots={slots} now={now} />
      <p className="mt-3 text-[15px] text-ink-faint">
        {startDate < now && endDate > now
          ? "This month has already started, so slots are placed from today."
          : "Slots are spread evenly and Sundays are left free."}{" "}
        You can move them later.
      </p>
    </>
  );

  return (
    <>
      <Link href="/clients" className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4.5" aria-hidden /> Clients
      </Link>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          <ol className="mt-1 mb-6 flex gap-2" aria-label="Steps">
            {steps.map((item, index) => (
              <li key={item.name} aria-current={index === step ? "step" : undefined} className="flex-1">
                <span className={cn("block h-1.5 rounded-full", index <= step ? "bg-ink" : "bg-line-strong/35")} />
                <span
                  className={cn(
                    "mt-1.5 flex items-center gap-1 text-sm",
                    index === step ? "font-semibold" : "text-ink-faint",
                  )}
                >
                  {index < step && <Check className="size-3.5" aria-label="Done:" />}
                  {item.name}
                </span>
              </li>
            ))}
          </ol>
          <form onSubmit={onSubmit} onChange={(event) => setErrors((all) => without(all, event))} noValidate className="rounded-3xl border bg-surface p-5 sm:p-8">
            <h1 ref={top} tabIndex={-1} className="mb-6 text-[1.75rem] leading-tight font-bold tracking-tight focus:outline-none">
              {steps[step].title}
            </h1>
            {step === 0 && <ProfileFields value={profile} onChange={setProfile} errors={errors} logo={logo} onLogo={setLogo} />}
            {step === 1 && <PackageEditor value={pack} onChange={setPack} />}
            {step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="First day"
                    type="date"
                    value={startDate}
                    name="startDate" error={errors.startDate}
                    onChange={(event) => (setStart(event.target.value), setEnd(undefined))}
                  />
                  <Field
                    label="Renewal date"
                    type="date"
                    value={endDate}
                    min={startDate}
                    name="endDate" error={errors.endDate}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                </div>
                {datesOk && (
                  <p className="text-ink-soft">
                    Their last day is <strong className="text-ink">{longDay(addDays(endDate, -1))}</strong>. A post on the renewal
                    date belongs to the next month.
                  </p>
                )}
                <div className="border-t pt-5 lg:hidden">{calendar}</div>
              </div>
            )}
            {step === 3 && (
              <div className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="Price a month (₹)"
                    inputMode="decimal"
                    placeholder="20,000"
                    value={billing.price}
                    name="price" error={errors.price}
                    hint="Leave empty if it isn't agreed yet."
                    onChange={(event) => setBilling({ ...billing, price: event.target.value })}
                  />
                  <Field
                    label="Payment due"
                    type="date"
                    value={bill.dueDate}
                    min={startDate}
                    name="dueDate" error={errors.dueDate}
                    onChange={(event) => setDue(event.target.value)}
                  />
                </div>
                <Field
                  label="Advance received (₹)"
                  optional
                  inputMode="decimal"
                  placeholder="10,000"
                  value={billing.advance}
                  name="advance" error={errors.advance}
                  onChange={(event) => setBilling({ ...billing, advance: event.target.value })}
                />
                {billing.advance.trim() && (
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field
                      label="Received on"
                      type="date"
                      value={bill.advanceDate}
                      max={now}
                      name="advanceDate" error={errors.advanceDate}
                      onChange={(event) => setPaid(event.target.value)}
                    />
                    <SelectField
                      label="Paid by"
                      value={billing.advanceMethod}
                      onChange={(event) => setBilling({ ...billing, advanceMethod: event.target.value })}
                    >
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
            <div className="mt-6">
              <FormError>{errors.form}</FormError>
            </div>
            <div className="mt-6 flex justify-between gap-3">
              {step > 0 ? (
                <Button look="plain" onClick={() => goTo(step - 1)} disabled={busy}>
                  Back
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" busy={busy}>
                {last ? "Add client" : "Continue"}
              </Button>
            </div>
          </form>
        </div>

        <aside aria-label="Preview" className="hidden rounded-3xl border bg-surface p-6 lg:sticky lg:top-10 lg:mt-14 lg:block">
          <h2 className="truncate text-xl font-bold">{profile.name.trim() || "New client"}</h2>
          {datesOk && (
            <p className="mb-3 text-ink-soft">
              {longDay(startDate)} to {longDay(addDays(endDate, -1))}
            </p>
          )}
          <PackageList pack={pack} />
          <div className="mt-5">{calendar}</div>
        </aside>
      </div>
    </>
  );
}
