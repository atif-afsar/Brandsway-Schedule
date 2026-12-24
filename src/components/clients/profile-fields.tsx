"use client";

import { ImageUp, Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button, buttonStyle } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { MAX_IMAGE_BYTES, PLATFORMS, type Platform } from "@/lib/clients";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import { ClientLogo } from "./client-logo";

/** What the form holds while typing. Empty text becomes "not set" when saved. */
export type ProfileDraft = {
  name: string;
  contactName: string;
  contactPhone: string;
  whatsappGroupName: string;
  platforms: Platform[];
  brandColors: string[];
  driveFolderUrl: string;
};
export const emptyProfile: ProfileDraft = {
  name: "",
  contactName: "",
  contactPhone: "",
  whatsappGroupName: "",
  platforms: ["instagram"],
  brandColors: [],
  driveFolderUrl: "",
};

type Props = {
  value: ProfileDraft;
  onChange: (value: ProfileDraft) => void;
  errors: Record<string, string>;
  logo: File | null;
  onLogo: (file: File | null) => void;
  savedLogo?: string | null;
  /** The name is asked for elsewhere on the page. */
  nameless?: boolean;
};

function LogoPicker({ name, logo, onLogo, savedLogo }: { name: string } & Pick<Props, "logo" | "onLogo" | "savedLogo">) {
  const id = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (!logo) return;
    const url = URL.createObjectURL(logo);
    // The address only exists in this browser and has to be released again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);
  return (
    <div>
      <div className="flex items-center gap-4">
        <ClientLogo name={name || "?"} logo={(logo && preview) || savedLogo || null} className="size-16 rounded-2xl text-lg" />
        <div>
          <input
            id={id}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="peer sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              const tooBig = Boolean(file && file.size > MAX_IMAGE_BYTES);
              setProblem(tooBig ? text.errors.BAD_IMAGE : undefined);
              if (file && !tooBig) onLogo(file);
            }}
          />
          <label
            htmlFor={id}
            className={cn(buttonStyle({ look: "plain" }), "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2")}
          >
            <ImageUp aria-hidden /> {logo || savedLogo ? "Change logo" : "Add logo"}
          </label>
        </div>
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm font-medium text-brand-deep">
          {problem}
        </p>
      )}
    </div>
  );
}

export function ProfileFields({ value, onChange, errors, logo, onLogo, savedLogo, nameless }: Props) {
  const set = (change: Partial<ProfileDraft>) => onChange({ ...value, ...change });
  const type = (key: "name" | "contactName" | "contactPhone" | "whatsappGroupName" | "driveFolderUrl") => ({
    name: key,
    value: value[key],
    error: errors[key],
    onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value }),
    autoComplete: "off",
  });
  return (
    <div className="space-y-5">
      {!nameless && <Field label="Client name" {...type("name")} />}
      <LogoPicker name={value.name} logo={logo} onLogo={onLogo} savedLogo={savedLogo} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Contact person" optional {...type("contactName")} />
        <Field label="Phone" type="tel" optional {...type("contactPhone")} />
      </div>
      <fieldset>
        <legend className="mb-2 text-[15px] font-semibold">Platforms</legend>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((platform) => (
            <label
              key={platform}
              className="flex min-h-11 cursor-pointer items-center rounded-full border border-line-strong/60 px-4 font-medium text-ink-soft transition-colors hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={value.platforms.includes(platform)}
                onChange={(event) =>
                  set({
                    platforms: event.target.checked
                      ? [...value.platforms, platform]
                      : value.platforms.filter((other) => other !== platform),
                  })
                }
              />
              {text.platforms[platform]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="WhatsApp group name" optional hint="So the right group is easy to find when sharing posts." {...type("whatsappGroupName")} />
      <Field label="Google Drive folder" type="url" optional placeholder="https://drive.google.com/…" {...type("driveFolderUrl")} />
      <fieldset>
        <legend className="mb-2 text-[15px] font-semibold">Brand colours</legend>
        <div className="flex flex-wrap items-center gap-2">
          {value.brandColors.map((color, index) => (
            <span key={index} className="flex h-11 items-center rounded-full border pl-1.5">
              <input
                type="color"
                value={color}
                aria-label={`Brand colour ${index + 1}`}
                onChange={(event) => set({ brandColors: value.brandColors.with(index, event.target.value) })}
                className="size-8 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border [&::-webkit-color-swatch-wrapper]:p-0"
              />
              <span className="ml-2 text-sm font-medium uppercase">{color}</span>
              <button
                type="button"
                aria-label={`Remove colour ${color}`}
                onClick={() => set({ brandColors: value.brandColors.toSpliced(index, 1) })}
                className="grid size-11 place-items-center rounded-full text-ink-faint hover:text-ink"
              >
                <X className="size-4" aria-hidden />
              </button>
            </span>
          ))}
          {value.brandColors.length < 6 && (
            <Button look="plain" onClick={() => set({ brandColors: [...value.brandColors, "#808080"] })}>
              <Plus aria-hidden /> Add colour
            </Button>
          )}
        </div>
      </fieldset>
    </div>
  );
}
