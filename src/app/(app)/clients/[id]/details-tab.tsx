"use client";

import { ExternalLink, Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PackageList } from "@/components/clients/post-type";
import { Button } from "@/components/ui/button";
import type { ClientView } from "@/lib/clients";
import { longDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { text } from "@/lib/text";
import { PackageDialog, PriceDialog, ProfileDialog } from "./edit-dialogs";

function Card({ title, onEdit, action = "Edit", children }: { title: string; onEdit?: () => void; action?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-surface p-6">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {onEdit && (
          <Button look="plain" onClick={onEdit} aria-label={`${action} ${title.toLowerCase()}`}>
            <Pencil aria-hidden /> {action}
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="py-3 sm:grid sm:grid-cols-[10rem_1fr] sm:gap-4">
    <dt className="text-ink-faint">{name}</dt>
    <dd className="min-w-0 font-medium break-words">{children ?? <span className="font-normal text-ink-faint">Not added</span>}</dd>
  </div>
);

export function DetailsTab({ client }: { client: ClientView }) {
  const [open, setOpen] = useState<"profile" | "package" | "price">();
  const close = () => setOpen(undefined);
  const { billing } = client;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
      <Card title="Profile" onEdit={() => setOpen("profile")}>
        <dl className="divide-y divide-line">
          <Row name="Contact person">{client.contactName}</Row>
          <Row name="Phone">
            {client.contactPhone && (
              <a href={`tel:${client.contactPhone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center underline underline-offset-4 sm:-my-2.5">
                {client.contactPhone}
              </a>
            )}
          </Row>
          <Row name="WhatsApp group">{client.whatsappGroupName}</Row>
          <Row name="Platforms">
            {client.platforms.length ? client.platforms.map((platform) => text.platforms[platform]).join(", ") : null}
          </Row>
          <Row name="Drive folder">
            {client.driveFolderUrl && (
              <a
                href={client.driveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4 sm:-my-2.5"
              >
                Open folder <ExternalLink className="size-4" aria-hidden />
              </a>
            )}
          </Row>
          <Row name="Brand colours">
            {client.brandColors.length ? (
              <span className="flex flex-wrap gap-x-4 gap-y-2">
                {client.brandColors.map((color, index) => (
                  <span key={index} className="flex items-center gap-2 text-[15px] uppercase">
                    <span className="size-6 rounded-full border" style={{ backgroundColor: color }} />
                    {color}
                  </span>
                ))}
              </span>
            ) : null}
          </Row>
        </dl>
      </Card>
      <div className="space-y-5">
        <Card title="Package" onEdit={() => setOpen("package")}>
          <PackageList pack={client.package} />
          <p className="mt-3 text-[15px] text-ink-faint">Renews on day {client.billingDay} of each month.</p>
        </Card>
        {billing !== undefined && (
          <Card title="Price" onEdit={billing ? () => setOpen("price") : undefined} action={billing?.price == null ? "Set" : "Edit"}>
            {!billing ? (
              <p className="text-ink-soft">There is no active month to price.</p>
            ) : billing.price === null ? (
              <p className="text-lg font-semibold text-brand-deep">Price not set</p>
            ) : (
              <p>
                <span className="text-2xl font-bold tabular-nums">{formatMoney(billing.price)}</span>{" "}
                <span className="text-ink-faint">a month</span>
              </p>
            )}
            {billing?.dueDate && <p className="mt-1 text-ink-soft">This month&rsquo;s payment is due {longDay(billing.dueDate)}</p>}
          </Card>
        )}
      </div>
      {open === "profile" && <ProfileDialog client={client} onClose={close} />}
      {open === "package" && <PackageDialog client={client} onClose={close} />}
      {open === "price" && <PriceDialog client={client} onClose={close} />}
    </div>
  );
}
