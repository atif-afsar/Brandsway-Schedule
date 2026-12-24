"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/app/form-error";
import { useSubmit } from "@/components/app/form";
import { PackageEditor } from "@/components/clients/package-editor";
import { ProfileFields, type ProfileDraft } from "@/components/clients/profile-fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import type { ClientView } from "@/lib/clients";

type Props = { client: ClientView; onClose: () => void };

function EditForm({ title, note, children, form, onClose }: {
  title: string;
  note?: string;
  children: ReactNode;
  form: ReturnType<typeof useSubmit>;
  onClose: () => void;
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
          <Button type="submit" busy={form.busy}>
            Save changes
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function useSave(onClose: () => void) {
  const router = useRouter();
  return () => {
    toast.success("Changes saved");
    onClose();
    router.refresh();
  };
}

export function ProfileDialog({ client, onClose }: Props) {
  const saved = useSave(onClose);
  const [logo, setLogo] = useState<File | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>({
    name: client.name,
    contactName: client.contactName ?? "",
    contactPhone: client.contactPhone ?? "",
    whatsappGroupName: client.whatsappGroupName ?? "",
    platforms: client.platforms,
    brandColors: client.brandColors,
    driveFolderUrl: client.driveFolderUrl ?? "",
  });
  const form = useSubmit(async () => {
    // The logo goes last, because saving it also counts as a change to the client.
    await api("PATCH", `/api/clients/${client.id}`, { ...draft, seen: client.seen });
    if (logo) {
      await api("POST", `/api/clients/${client.id}/logo`, logo).catch((error) =>
        toast.error(`The profile was saved, but not the logo. ${messageOf(error)}`),
      );
    }
    saved();
  });
  return (
    <EditForm title="Edit profile" form={form} onClose={onClose}>
      <ProfileFields value={draft} onChange={setDraft} errors={form.fields} logo={logo} onLogo={setLogo} savedLogo={client.logo} />
    </EditForm>
  );
}

export function PackageDialog({ client, onClose }: Props) {
  const saved = useSave(onClose);
  const [pack, setPack] = useState(client.package);
  const form = useSubmit(async () => {
    await api("POST", `/api/clients/${client.id}/package`, pack);
    saved();
  });
  return (
    <EditForm
      title="Edit package"
      note="This applies from the next month. The current month keeps the package it started with. If the next month is already prepared, it changes too."
      form={{ ...form, error: form.error ?? form.fields.form }}
      onClose={onClose}
    >
      <PackageEditor value={pack} onChange={setPack} />
    </EditForm>
  );
}

export function PriceDialog({ client, onClose }: Props) {
  const saved = useSave(onClose);
  const active = client.cycles.find((cycle) => cycle.status === "active");
  const form = useSubmit(async (data) => {
    await api("POST", `/api/clients/${client.id}/price`, Object.fromEntries(data));
    saved();
  });
  const price = client.billing?.price;
  return (
    <EditForm title="Price" note="Applies to the current month and the ones after it." form={form} onClose={onClose}>
      <Field
        label="Price a month (₹)"
        name="price"
        inputMode="decimal"
        placeholder="20,000"
        defaultValue={price == null ? "" : String(price / 100)}
        error={form.fields.price}
        autoComplete="off"
      />
      <Field
        label="Payment due this month"
        name="dueDate"
        type="date"
        min={active?.start}
        defaultValue={client.billing?.dueDate ?? active?.start}
        error={form.fields.dueDate}
      />
    </EditForm>
  );
}
