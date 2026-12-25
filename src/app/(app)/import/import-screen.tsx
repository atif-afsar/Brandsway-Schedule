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
import { cn } from "@/lib/utils";
import { readTracker } from "@/lib/tracker";
import type { ImportClient } from "@/server/import";
import { CalendarImport } from "./calendar-import";
import { PaymentImport } from "./payment-import";
import { TrackerImport } from "./tracker-import";

type Kind = "content" | "payments" | "tracker";
type Props = { content: boolean; money: boolean; clients: ImportClient[]; people: Person[]; known: KnownClient[]; now: string };

const has = (grid: Grid, kind: "content" | "payments") => {
  const { columns } = kind === "content" ? matchColumns(grid, CONTENT_FIELDS) : matchColumns(grid, PAYMENT_FIELDS);
  return kind === "content" ? "type" in columns && columns.type >= 0 && columns.date >= 0 : "client" in columns && columns.client >= 0 && columns.start >= 0;
};

/** One place for every sheet. The headings show whether it holds content or payments. */
export function ImportScreen({ content, money, clients, people, known, now }: Props) {
  const [file, setFile] = useState<{ name: string; grids: Grid[]; kind: Kind }>();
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
      const tracker = grids.findIndex((grid) => readTracker(grid, now)?.length);
      const calendar = tracker < 0 && grids.some((grid) => has(grid, "content"));
      const payments = grids.findIndex((grid) => has(grid, "payments"));
      if (!grids.length) setProblem("This file has no rows in it.");
      else if (calendar && !content) setProblem("This is a content calendar. Ask the owner or social manager to import it.");
      else if (!calendar && !money) setProblem(tracker >= 0 || payments >= 0 ? "This is a payment sheet. Ask the owner or HR to import it." : "No content calendar was found in this file. Each tab needs a Date and a Post type column.");
      else {
        setFile({ name: picked.name, grids, kind: tracker >= 0 ? "tracker" : calendar ? "content" : "payments" });
        setTab(Math.max(tracker, payments, 0));
      }
    } catch {
      setProblem("This file couldn't be read. Download it again as .xlsx, then try once more.");
    }
    setReading(false);
  }

  const grid = file?.grids[tab];
  return (
    <>
      <PageHeader title="Import Excel" />
      {!file ? (
        <Picker onFile={open} reading={reading} problem={problem} content={content} money={money} />
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
            <p className="flex min-h-11 min-w-0 flex-1 basis-56 items-center gap-3 font-semibold">
              <FileSpreadsheet className="size-6 shrink-0 text-green" aria-hidden />
              <span className="truncate">{file.name}</span>
            </p>
            {file.kind === "payments" && file.grids.length > 1 && (
              <SelectField label="Sheet tab" value={tab} onChange={(event) => setTab(Number(event.target.value))} className="w-full sm:w-64">
                {file.grids.map((item, index) => (
                  <option key={index} value={index}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
            )}
            <Button look="plain" onClick={() => setFile(undefined)}>
              Choose another file
            </Button>
          </div>
          {file.kind === "content" ? (
            <CalendarImport grids={file.grids} fileName={file.name} clients={clients} people={people} now={now} />
          ) : file.kind === "tracker" ? (
            <TrackerImport key={tab} grids={file.grids} tab={tab} known={known} now={now} />
          ) : (
            grid && (
              <Matched key={tab} grid={grid} fields={PAYMENT_FIELDS}>
                {(header, columns) => <PaymentImport grid={grid} header={header} columns={columns} known={known} now={now} />}
              </Matched>
            )
          )}
        </>
      )}
    </>
  );
}

function Picker({ onFile, reading, problem, content, money }: { onFile: (file?: File) => void; reading: boolean; problem?: string; content: boolean; money: boolean }) {
  const id = useId();
  const [over, setOver] = useState(false);
  const drag = (event: DragEvent, on: boolean) => (event.preventDefault(), setOver(on));
  return (
    <div
      onDragOver={(event) => drag(event, true)}
      onDragLeave={(event) => drag(event, false)}
      onDrop={(event) => (drag(event, false), onFile(event.dataTransfer.files[0]))}
      className={cn("rounded-3xl border bg-surface px-5 py-12 text-center sm:py-16", over && "border-ink bg-sunken")}
    >
      <FileSpreadsheet className="mx-auto size-10 text-ink-faint" aria-hidden />
      <h2 className="mt-3 text-xl font-bold">Choose your Excel file</h2>
      <p className="mx-auto mt-1 mb-6 max-w-md text-ink-soft">
        {content && "Your content calendar with all clients, one tab each"}
        {content && money && ". Or your payment sheet"}
        {!content && "Your payment sheet"}. You see everything before it is saved.
      </p>
      <input id={id} type="file" accept=".xlsx,.csv" className="peer sr-only" disabled={reading} onChange={(event) => (onFile(event.target.files?.[0]), (event.target.value = ""))} />
      <label htmlFor={id} className={cn(buttonStyle(), "min-h-12 cursor-pointer px-6 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2")}>
        {reading && <LoaderCircle className="animate-spin" aria-hidden />}
        {reading ? "Reading the file" : "Choose file"}
      </label>
      <div className="mx-auto mt-5 max-w-md text-left">
        <FormError>{problem}</FormError>
      </div>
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
