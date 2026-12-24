"use client";

import { FileSpreadsheet, LoaderCircle } from "lucide-react";
import { useId, useState, type DragEvent, type ReactNode } from "react";
import { PageHeader } from "@/components/app/page-header";
import { FormError } from "@/components/app/form-error";
import { Button, buttonStyle } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import type { KnownClient } from "@/lib/import";
import type { Person } from "@/lib/posts";
import { MAX_SHEET_BYTES, readFile } from "@/lib/read-file";
import { CONTENT_FIELDS, headings, matchColumns, PAYMENT_FIELDS, type Columns, type Grid } from "@/lib/sheet";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import type { ImportClient } from "@/server/import";
import { ContentImport } from "./content-import";
import { PaymentImport } from "./payment-import";

type Kind = "content" | "payments";
type Props = { content: boolean; money: boolean; clients: ImportClient[]; people: Person[]; known: KnownClient[]; now: string };

export function ImportScreen({ content, money, clients, people, known, now }: Props) {
  const [kind, setKind] = useState<Kind>(content ? "content" : "payments");
  const [file, setFile] = useState<{ name: string; grids: Grid[]; id: number }>();
  const [tab, setTab] = useState(0);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function open(picked?: File) {
    if (!picked) return;
    setProblem(undefined);
    if (!/\.(xlsx|csv)$/i.test(picked.name)) return setProblem("Choose an Excel (.xlsx) or CSV file. In Google Sheets, use File, Download, Microsoft Excel.");
    if (picked.size > MAX_SHEET_BYTES) return setProblem("This file is over 10 MB. Keep only the sheets you need, then try again.");
    setReading(true);
    try {
      const grids = await readFile(picked);
      if (!grids.length) setProblem("This file has no rows in it.");
      else {
        setFile({ name: picked.name, grids, id: Date.now() });
        setTab(0);
      }
    } catch {
      setProblem("This file couldn't be read. Download it again as .xlsx, then try once more.");
    }
    setReading(false);
  }

  const grid = file?.grids[tab];
  return (
    <>
      <PageHeader title={text.pages.import} note="Bring in your existing sheets. Nothing is saved until you check the preview and confirm." />
      {content && money && (
        <div role="group" aria-label="What to import" className="mb-5 flex max-w-sm rounded-xl border bg-surface">
          {(["content", "payments"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={kind === key}
              onClick={() => setKind(key)}
              className="min-h-11 flex-1 rounded-xl font-semibold text-ink-soft aria-pressed:bg-ink aria-pressed:text-white"
            >
              {key === "content" ? "Content sheet" : "Payment sheet"}
            </button>
          ))}
        </div>
      )}
      {!file ? (
        <Picker onFile={open} reading={reading} problem={problem} kind={kind} />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3 rounded-3xl border bg-surface p-4 sm:p-5">
            <p className="flex min-h-12 min-w-0 flex-1 basis-56 items-center gap-3 font-semibold">
              <FileSpreadsheet className="size-6 shrink-0 text-green" aria-hidden />
              <span className="truncate">{file.name}</span>
            </p>
            {file.grids.length > 1 && (
              <SelectField label="Sheet tab" value={tab} onChange={(event) => setTab(Number(event.target.value))} className="w-full sm:w-64">
                {file.grids.map((item, index) => (
                  <option key={index} value={index}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
            )}
            <Button look="plain" className="min-h-12 max-sm:w-full" onClick={() => setFile(undefined)}>
              Choose another file
            </Button>
          </div>
          {grid && kind === "content" && (
            <Matched key={`${file.id}-${tab}-content`} grid={grid} fields={CONTENT_FIELDS}>
              {(header, columns) => <ContentImport grid={grid} header={header} columns={columns} clients={clients} people={people} now={now} />}
            </Matched>
          )}
          {grid && kind === "payments" && (
            <Matched key={`${file.id}-${tab}-payments`} grid={grid} fields={PAYMENT_FIELDS}>
              {(header, columns) => <PaymentImport grid={grid} header={header} columns={columns} known={known} now={now} />}
            </Matched>
          )}
        </>
      )}
    </>
  );
}

function Picker({ onFile, reading, problem, kind }: { onFile: (file?: File) => void; reading: boolean; problem?: string; kind: Kind }) {
  const id = useId();
  const [over, setOver] = useState(false);
  const drag = (event: DragEvent, on: boolean) => (event.preventDefault(), setOver(on));
  const wanted = Object.values(kind === "content" ? CONTENT_FIELDS : PAYMENT_FIELDS).map((field) => field.name);
  return (
    <div
      onDragOver={(event) => drag(event, true)}
      onDragLeave={(event) => drag(event, false)}
      onDrop={(event) => (drag(event, false), onFile(event.dataTransfer.files[0]))}
      className={cn("rounded-3xl border bg-surface px-5 py-12 text-center sm:py-16", over && "border-ink bg-sunken")}
    >
      <FileSpreadsheet className="mx-auto size-10 text-ink-faint" aria-hidden />
      <h2 className="mt-3 text-xl font-bold">{kind === "content" ? "Choose a client's content sheet" : "Choose your payment sheet"}</h2>
      <p className="mx-auto mt-1 mb-6 max-w-md text-ink-soft">
        Excel (.xlsx) is best, because CSV files lose the links behind words. In Google Sheets, use File, Download, Microsoft Excel.
      </p>
      <input id={id} type="file" accept=".xlsx,.csv" className="peer sr-only" disabled={reading} onChange={(event) => (onFile(event.target.files?.[0]), (event.target.value = ""))} />
      <label htmlFor={id} className={cn(buttonStyle(), "min-h-12 cursor-pointer px-6 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2")}>
        {reading && <LoaderCircle className="animate-spin" aria-hidden />}
        {reading ? "Reading the file" : "Choose file"}
      </label>
      <div className="mx-auto mt-5 max-w-md text-left">
        <FormError>{problem}</FormError>
      </div>
      <p className="mx-auto mt-6 max-w-md text-[15px] text-ink-faint">Columns it looks for: {wanted.join(", ")}.</p>
    </div>
  );
}

type Fields<K extends string> = Record<K, { name: string; required: boolean; words: readonly string[] }>;
/** Matches columns by their headings, and asks only when a needed one is missing. */
function Matched<K extends string>({ grid, fields, children }: { grid: Grid; fields: Fields<K>; children: (header: number, columns: Columns<K>) => ReactNode }) {
  const [found] = useState(() => matchColumns(grid, fields));
  const [columns, setColumns] = useState(found.columns);
  const keys = Object.keys(fields) as K[];
  const missing = keys.filter((key) => fields[key].required && columns[key] < 0);
  const [open, setOpen] = useState(missing.length > 0);
  const names = headings(grid, found.header);
  return (
    <>
      <section className="mb-5 rounded-3xl border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{missing.length ? "Match the columns" : "Columns matched"}</h2>
          {!missing.length && (
            <Button look="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? "Hide" : "Check or change"}
            </Button>
          )}
        </div>
        {missing.length > 0 && <p className="mb-3 text-ink-soft">Choose the column for {missing.map((key) => fields[key].name.toLowerCase()).join(", ")}.</p>}
        {(open || missing.length > 0) && (
          <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {keys.map((key) => (
              <SelectField
                key={key}
                label={fields[key].name}
                value={columns[key]}
                onChange={(event) => (setColumns({ ...columns, [key]: Number(event.target.value) }), setOpen(true))}
              >
                <option value={-1}>{fields[key].required ? "Choose a column" : "Not in this sheet"}</option>
                {names.map((name, index) => (
                  <option key={index} value={index}>
                    {name}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        )}
      </section>
      {!missing.length && children(found.header, columns)}
    </>
  );
}
