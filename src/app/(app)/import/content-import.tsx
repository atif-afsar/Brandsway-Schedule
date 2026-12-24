"use client";

import { Link2, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FormError } from "@/components/app/form-error";
import { announceChange } from "@/components/app/live";
import { StatusBadge } from "@/components/app/status-badge";
import { TypeMark } from "@/components/posts/parts";
import { Button } from "@/components/ui/button";
import { inputStyle, SelectField } from "@/components/ui/field";
import { api, messageOf } from "@/lib/api";
import { POST_TYPES, type PostType } from "@/lib/cycles";
import { addDays, dayName, longDay } from "@/lib/dates";
import type { ContentImport as Request } from "@/lib/import";
import type { Person } from "@/lib/posts";
import { guessOrder, lacksYear, missingMonths, plain, readContent, readDate, readType, sameName, type Columns, type ContentAnswers, type ContentField, type ContentRow, type Existing, type Grid } from "@/lib/sheet";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";
import type { ImportClient } from "@/server/import";
import { Choices, ConfirmBar, DateQuestions, Finished, Notice, Question } from "./parts";

type Props = { grid: Grid; header: number; columns: Columns<ContentField>; clients: ImportClient[]; people: Person[]; now: string };
const TYPES = POST_TYPES.map((type): [PostType, string] => [type, text.postTypes[type].one]);
const FIT = 30;
const count = (n: number, one = "row") => `${n} ${one}${n === 1 ? "" : "s"}`;
const rowList = (rows: ContentRow[]) => (rows.length === 1 ? "row " : "rows ") + rows.slice(0, 12).map((row) => row.row).join(", ") + (rows.length > 12 ? " and more" : "");

/** "Dev" finds Dev Nair, as long as only one person has that first name. */
function findPerson(name: string, people: Person[]): string | null {
  const exact = people.find((person) => sameName(person.name, name));
  if (exact) return exact.id;
  const first = people.filter((person) => sameName(person.name.split(/\s+/)[0], name.split(/\s+/)[0]));
  return first.length === 1 ? first[0].id : null;
}

export function ContentImport({ grid, header, columns, clients, people, now }: Props) {
  const [clientId, setClientId] = useState(() => clients.find((client) => sameName(client.name, grid.name))?.id ?? "");
  const [existing, setExisting] = useState<{ id: string; data: Existing }>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number>();
  const [all, setAll] = useState(false);
  const [pastMonths, setPastMonths] = useState<"add" | "skip">();

  const dates = useMemo(() => grid.rows.slice(header + 1).map((row) => row[columns.date] ?? { text: "" }), [grid, header, columns.date]);
  const guess = useMemo(() => guessOrder(dates), [dates]);
  const [orderSettled, setOrderSettled] = useState(!guess || guess.certain);
  const [answers, setAnswers] = useState<ContentAnswers>({
    order: guess?.order ?? "dmy", year: Number(now.slice(0, 4)), types: {}, rows: {}, people: {}, months: [], skipMonthless: false,
  });
  const set = (change: Partial<ContentAnswers>) => setAnswers((all) => ({ ...all, ...change }));

  useEffect(() => {
    if (!clientId) return;
    let current = true;
    api<Existing>("GET", `/api/clients/${clientId}/import`).then(
      (data) => current && (setExisting({ id: clientId, data }), setProblem(undefined)),
      (error) => current && setProblem(messageOf(error)),
    );
    return () => void (current = false);
  }, [clientId]);

  const client = clients.find((item) => item.id === clientId);
  const known = existing?.id === clientId ? existing.data : undefined;

  const plan = useMemo(() => {
    if (!known || !client) return null;
    const first = readContent(grid, header, columns, answers, known);
    const outside = first.rows.filter((row) => row.problem === "month");
    const months = missingMonths(outside.map((row) => row.date!), known.cycles, client.billingDay, now);
    const { rows, empty } = pastMonths ? readContent(grid, header, columns, { ...answers, months: pastMonths === "add" ? months : [], skipMonthless: true }, known) : first;
    return { rows, empty, months, outside };
  }, [grid, header, columns, answers, known, client, pastMonths, now]);

  const choose = (
    <div className="rounded-3xl border bg-surface p-4 sm:p-5">
      <SelectField label="Which client is this sheet for?" value={clientId} onChange={(event) => (setClientId(event.target.value), setPastMonths(undefined))} className="max-w-md">
        <option value="">Choose a client</option>
        {clients.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </SelectField>
      {!clients.length && (
        <p className="mt-3 text-ink-soft">
          There are no clients yet.{" "}
          <Link href="/clients/new" className="font-semibold underline underline-offset-4">
            Add one first
          </Link>
        </p>
      )}
    </div>
  );
  if (done !== undefined)
    return (
      <Finished title={`${count(done, "post")} added to ${client!.name}`}>
        <Button asChild>
          <Link href={`/clients/${clientId}?view=table`}>Open {client!.name}</Link>
        </Button>
        <p className="w-full text-ink-soft">To import another client, choose another tab or file above.</p>
      </Finished>
    );
  if (!plan)
    return (
      <>
        {choose}
        {problem ? (
          <div className="mt-4">
            <FormError>{problem}</FormError>
          </div>
        ) : (
          clientId && (
            <p role="status" className="flex items-center justify-center gap-2.5 py-14 text-ink-soft">
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Checking this client&rsquo;s posts
            </p>
          )
        )}
      </>
    );

  const { rows } = plan;
  // Answered questions stay on the page, so an answer can be changed.
  const words = new Map<string, ContentRow[]>();
  for (const row of rows) if (readType(row.typeWords) === null) words.set(plain(row.typeWords), [...(words.get(plain(row.typeWords)) ?? []), row]);
  const untyped = rows.filter((row) => ["", "holiday"].includes(readType(row.typeWords) ?? "unknown"));
  const undated = rows.filter((row) => row.problem === "date" || (!row.date && answers.rows[row.row] === "skip" && !untyped.includes(row)));
  const repeats = rows.filter((row) => row.repeat);
  const ready = rows.filter((row) => !row.problem && !row.skipped);
  const unticked = rows.filter((row) => !row.skipped && !row.problem && !row.ticked && row.date! < now);
  const names = [...new Set(ready.map((row) => row.person).filter(Boolean))];
  const personOf = (name: string) => (name ? (name in answers.people ? answers.people[name] : findPerson(name, people)) : null);
  const statusOf = (row: ContentRow) => (row.ticked ? "posted" : row.date! < now ? (answers.past ?? "idea") : "idea");
  const later = plan.outside.filter((row) => !plan.months.some((month) => row.date! >= month.start && row.date! < month.end));
  const lost = ready.filter((row) => row.lostLink);

  const left =
    (orderSettled ? 0 : 1) +
    [...words.values()].filter((group) => group.some((row) => row.problem === "type")).length +
    untyped.filter((row) => row.problem === "untyped").length +
    (undated.some((row) => row.problem === "date") ? 1 : 0) +
    (plan.outside.length && !pastMonths ? 1 : 0) +
    (unticked.length && !answers.past ? 1 : 0);

  async function confirm() {
    setBusy(true);
    setProblem(undefined);
    const usedMonths = pastMonths === "add" ? plan!.months : [];
    const request: Request = {
      months: usedMonths,
      rows: ready.map((row) => ({
        type: row.type!, date: row.date!, topic: row.topic, caption: row.caption, assigneeId: personOf(row.person), status: statusOf(row), liveUrl: row.link, repeat: row.repeat,
      })),
    };
    try {
      const { count: made } = await api<{ count: number }>("POST", `/api/clients/${clientId}/import`, request);
      setDone(made);
      announceChange();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      {choose}
      <DateQuestions
        sample={guess && !guess.certain ? { text: guess.sample.text, dmy: say(readDate(guess.sample, "dmy", answers.year)), mdy: say(readDate(guess.sample, "mdy", answers.year)) } : undefined}
        order={answers.order}
        settled={orderSettled}
        onOrder={(order) => (set({ order }), setOrderSettled(true))}
        years={dates.some(lacksYear) ? [-1, 0, 1].map((step) => Number(now.slice(0, 4)) + step) : undefined}
        year={answers.year}
        onYear={(year) => set({ year })}
      />
      {[...words].map(([word, group]) => (
        <Question key={word} title={`What is “${group[0].typeWords}”?`} note={`Used in ${rowList(group)}.`} open={group.some((row) => row.problem === "type")}>
          <Choices name={`Type for ${group[0].typeWords}`} value={answers.types[word]} options={[...TYPES, ["skip", "Leave these out"]]} onPick={(type) => set({ types: { ...answers.types, [word]: type } })} />
        </Question>
      ))}
      {untyped.length > 0 && (
        <Question title="These rows have content but no post type" open={untyped.some((row) => row.problem === "untyped")}>
          <ul className="space-y-3">
            {untyped.map((row) => (
              <li key={row.row} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="text-ink-faint">Row {row.row}:</span> {row.topic ?? row.link}
                </span>
                <select
                  aria-label={`Type for row ${row.row}`}
                  value={answers.rows[row.row] ?? ""}
                  onChange={(event) => set({ rows: { ...answers.rows, [row.row]: event.target.value as PostType | "skip" } })}
                  className={cn(inputStyle, "h-11 w-44 max-sm:w-full")}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  {TYPES.map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                  <option value="skip">Leave out</option>
                </select>
              </li>
            ))}
          </ul>
        </Question>
      )}
      {undated.length > 0 && (
        <Question
          title={`The date can't be read in ${count(undated.length)}`}
          note={`See ${rowList(undated)}. Correct the date in the sheet and choose the file again, or leave ${undated.length === 1 ? "it" : "them"} out.`}
          open={undated.some((row) => row.problem === "date")}
        >
          {undated.some((row) => row.problem === "date") && (
            <Button look="plain" onClick={() => set({ rows: { ...answers.rows, ...Object.fromEntries(undated.map((row) => [row.row, "skip" as const])) } })}>
              Leave {undated.length === 1 ? "it" : "them"} out
            </Button>
          )}
        </Question>
      )}
      {plan.outside.length > 0 && (
        <Question
          title={`${count(plan.outside.length)} ${plan.outside.length === 1 ? "is" : "are"} outside ${client!.name}'s months`}
          note={plan.months.length ? `To keep them, add ${plan.months.length === 1 ? "this past month" : "these past months"}: ${plan.months.map((month) => `${longDay(month.start)} to ${longDay(addDays(month.end, -1))}`).join("; ")}.` : "They are after the last month in the app. Renew the client first, then import them."}
          open={!pastMonths}
        >
          <Choices
            name="Rows outside the client's months"
            value={pastMonths}
            options={[
              ...(plan.months.length ? ([["add", `Add ${count(plan.months.length, "past month")}`]] as ["add", string][]) : []),
              ["skip", `Leave out ${count(plan.outside.length)}`],
            ]}
            onPick={setPastMonths}
          />
          {pastMonths === "add" && later.length > 0 && <p className="mt-3 text-ink-soft">{count(later.length)} after the last month will be left out.</p>}
        </Question>
      )}
      {unticked.length > 0 && (
        <Question title={`${count(unticked.length, "past post")} ${unticked.length === 1 ? "is" : "are"} not ticked as done. What happened?`} open={!answers.past}>
          <Choices
            name="Past posts that are not ticked"
            value={answers.past}
            options={[["posted", "They were posted"], ["cancelled", "They were cancelled"], ["idea", "Still to do (they will show as late)"]]}
            onPick={(past) => set({ past })}
          />
        </Question>
      )}
      {names.length > 0 && (
        <Question title="Who made these posts?" note="Matched by name. Change any that are wrong." open={false}>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {names.map((name) => (
              <li key={name}>
                <SelectField label={name} value={personOf(name) ?? ""} onChange={(event) => set({ people: { ...answers.people, [name]: event.target.value || null } })}>
                  <option value="">Unassigned</option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </SelectField>
              </li>
            ))}
          </ul>
        </Question>
      )}
      {repeats.length > 0 && (
        <Question
          title={`${count(repeats.length)} ${repeats.length === 1 ? "looks" : "look"} the same as a post already here`}
          note={`Same date, type and topic: ${rowList(repeats)} ${repeats.some((row) => row.skipped) ? "will be left out" : "will be added again"}.`}
          open={false}
        >
          <Button
            look="plain"
            onClick={() => {
              const keep = repeats.some((row) => row.skipped);
              const next = { ...answers.rows };
              for (const row of repeats) if (keep) next[row.row] = "keep";
              else delete next[row.row];
              set({ rows: next });
            }}
          >
            {repeats.some((row) => row.skipped) ? "Add them anyway" : "Leave them out"}
          </Button>
        </Question>
      )}
      {lost.length > 0 && <Notice>No web address was found behind the post link in {rowList(lost)}. {lost.length === 1 ? "This post is" : "These posts are"} added without a link.</Notice>}
      {plan.empty > 0 && <Notice>{count(plan.empty, "empty or holiday row")} skipped.</Notice>}

      {ready.length > 0 && (
        <section aria-labelledby="preview" className="rounded-3xl border bg-surface">
          <h2 id="preview" className="px-4 pt-4 pb-2 text-lg font-bold sm:px-5">
            {count(ready.length, "post")} to import
          </h2>
          <ul>
            {ready.slice(0, all ? undefined : FIT).map((row) => (
              <li key={row.row} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t px-4 py-3 sm:grid-cols-[3.5rem_7rem_minmax(0,1fr)_9rem_auto] sm:px-5">
                <span className="text-sm text-ink-faint max-sm:order-2 max-sm:text-right">Row {row.row}</span>
                <span className="font-medium whitespace-nowrap">{dayName(row.date!)}</span>
                <span className="flex min-w-0 items-center gap-2 max-sm:order-3 max-sm:col-span-2">
                  <TypeMark type={row.type!} />
                  <span className="truncate">{row.topic ?? <span className="text-ink-faint">No topic</span>}</span>
                  {row.link && <Link2 className="size-4 shrink-0 text-blue" aria-label="Has a link" />}
                </span>
                <span className="truncate text-[15px] text-ink-soft max-sm:order-4">{people.find((person) => person.id === personOf(row.person))?.name ?? "Unassigned"}</span>
                <span className="max-sm:order-5 max-sm:text-right">
                  <StatusBadge status={statusOf(row)} />
                </span>
              </li>
            ))}
          </ul>
          {ready.length > FIT && (
            <div className="border-t p-2 text-center">
              <Button look="quiet" onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `Show all ${ready.length}`}
              </Button>
            </div>
          )}
        </section>
      )}
      <ConfirmBar left={left} label={`Import ${count(ready.length, "post")}`} busy={busy} problem={problem} disabled={!ready.length} onConfirm={confirm} />
    </div>
  );
}
const say = (date: string | null) => date && longDay(date);
