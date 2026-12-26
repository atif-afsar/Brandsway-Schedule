import { z } from "zod";
import { date, packageSchema } from "./clients";
import { cycleEnd, POST_TYPES, type Package, type PostType } from "./cycles";
import { addDays, daysBetween, longDay, LONG_DAYS as DAY_NAMES, weekday } from "./dates";
import { CONTENT_FIELDS, guessOrder, isTicked, matchColumns, plain, readDate, readLink, sameName, tidy, type Cell, type Grid } from "./sheet";

/**
 * Reads a workbook of content calendars, where one tab is one client.
 * People type these by hand, so everything unclear gets a sensible answer instead of a question.
 */

export type Month = { start: string; end: string; status: "completed" | "active" | "draft" };
export type CalendarPost = {
  /** Row number as the spreadsheet shows it. */
  row: number;
  date: string;
  type: PostType;
  topic: string | null;
  caption: string | null;
  madeBy: string | null;
  posted: boolean;
  liveUrl: string | null;
  /** The finished design, usually a Google Drive file. */
  assetUrl: string | null;
};
export type Calendar = {
  name: string;
  /** The tab is hidden in Excel, or its last month ended long ago. */
  ended: boolean;
  months: Month[];
  posts: CalendarPost[];
  package: Package;
  billingDay: number;
  /** Rows with work but no readable date. */
  undated: number[];
  /** The first and last day in the sheet. */
  from: string;
  to: string;
  /** Rows whose day name does not belong to their date, usually a wrong year or month. */
  wrongDays: string[];
};

// Words -------------------------------------------------------------------------

/** Single-letter slips between two words: Crousel and Carousel, Hoilday and Holiday. */
function slips(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const TYPE_WORDS: [string, PostType | "holiday"][] = [
  ["reel", "reel"], ["reels", "reel"], ["video", "reel"], ["carousel", "carousel"], ["carousels", "carousel"], ["story", "story"], ["stories", "story"],
  ["holiday", "holiday"], ["post", "post"], ["posts", "post"], ["static", "post"], ["image", "post"], ["photo", "post"], ["poster", "post"],
];
/** The type behind typed words, or null when there are words but none is a type. */
export function typeOf(value: string): PostType | "holiday" | null {
  for (const word of value.toLowerCase().split(/[^a-z]+/).filter((part) => part.length > 2)) {
    const exact = TYPE_WORDS.find(([known]) => known === word) ?? TYPE_WORDS.find(([known]) => known.length > 4 && word.length > 4 && slips(word, known) <= 2);
    if (exact) return exact[1];
  }
  return null;
}
/** Notes that split a sheet into months, or say nothing happens that day. */
const isMarker = (words: string) => /\b(month\s*(start|begin)|(new|next)\s+month|month\s*end)/i.test(words);
const isNoise = (words: string) => !/[a-z0-9]/i.test(words) || /^(gap|off|holiday|(sun|mon|tues|wednes|thurs|fri|satur)day)$/i.test(words) || isMarker(words);
const isDayLabel = (words: string) => /^\d{1,2}\s*[a-z]{3,9}(\s*\/\s*\d{1,2}\s*[a-z]{3,9})*$/i.test(words);
const nameCase = (name: string) => name.toLowerCase().replace(/(^|[\s/])[a-z]/g, (letter) => letter.toUpperCase());
const isDrive = (address: string) => /(^|\.)(drive|docs|photos)\.google\.com$|dropbox|1drv|sharepoint|wetransfer/i.test(new URL(address).hostname);

// Months ------------------------------------------------------------------------

const FEW_DAYS = 10;
/** Cuts the sheet's days into months: at its own "Month start" notes, and every month in between. */
function monthsOf(days: string[], markers: string[], worked: string[], today: string): Month[] {
  const sorted = [...days].sort();
  const [first, last] = [sorted[0], sorted.at(-1)!];
  const starts = [first];
  for (const marker of [...new Set([...markers, addDays(last, 1)])].sort()) {
    if (marker <= first) continue;
    const from = starts.at(-1)!;
    const day = Number(from.slice(8));
    for (let next = cycleEnd(from, day); daysBetween(next, marker) > FEW_DAYS; next = cycleEnd(next, day)) starts.push(next);
    if (marker <= last && daysBetween(starts.at(-1)!, marker) > FEW_DAYS) starts.push(marker);
  }
  const months = starts.map((start, index) => {
    let end = starts[index + 1] ?? cycleEnd(start, Number(start.slice(8)));
    // Sheets often run a day or two over. Posts on those days still belong to this month.
    const over = worked.filter((day) => day >= end).sort().at(-1);
    if (index === starts.length - 1 && over) end = addDays(over, 1);
    return { start, end };
  });
  // One running month, one next month, and any number of finished ones. Months without work are left out.
  return months
    .filter(({ start, end }) => (start <= today && end > today) || worked.some((day) => day >= start && day < end))
    .map((month) => ({ ...month, status: month.end <= today ? ("completed" as const) : month.start <= today ? ("active" as const) : ("draft" as const) }))
    .filter((month, index, all) => month.status !== "draft" || all.findIndex((other) => other.status === "draft") === index);
}

// Tabs --------------------------------------------------------------------------

const NOTHING: Cell = { text: "" };
/** Null when a tab is not a content calendar. */
export function readCalendar(grid: Grid, fileName: string, today: string): Calendar | null {
  const { header, columns } = matchColumns(grid, CONTENT_FIELDS);
  if (columns.date < 0 || columns.type < 0) return null;
  const body = grid.rows.slice(header + 1);
  const order = guessOrder(body.map((row) => row[columns.date] ?? NOTHING))?.order ?? "dmy";
  const days: string[] = [];
  const markers: string[] = [];
  const posts: CalendarPost[] = [];
  const undated: number[] = [];
  const wrongDays: string[] = [];
  let marked = false;

  body.forEach((cells, index) => {
    const cell = (field: keyof typeof CONTENT_FIELDS) => cells[columns[field]] ?? NOTHING;
    const day = readDate(cell("date"), order, Number(today.slice(0, 4)));
    const typed = tidy(cell("type").text);
    const words = cell("topic").text.trim();
    const linkWords = tidy(cell("link").text);
    if (!typed && isMarker(words)) marked = true;
    if (day) {
      days.push(day);
      if (marked) markers.push(day);
      marked = false;
      const named = cells.slice(0, columns.date).map((item) => DAY_NAMES.findIndex((name) => name.toLowerCase() === tidy(item.text).toLowerCase())).find((at) => at >= 0);
      if (named !== undefined && named !== weekday(day)) wrongDays.push(`Row ${header + index + 2} says ${DAY_NAMES[named]}, but ${longDay(day)} is a ${DAY_NAMES[weekday(day)]}`);
    }
    const link = readLink(cell("link"));
    const name = isNoise(words) ? "" : words.replace(/^gap\s+/i, "");
    // Some people write the name of the video in the link column.
    const linkName = linkWords && !isNoise(linkWords) && !isDayLabel(linkWords) && !/^https?:/i.test(linkWords) ? linkWords.replace(/\.(mov|mp4|jpe?g|png)$/i, "") : "";
    const kinds = typed.split(/[|/&,+]/).map(typeOf).filter((kind) => kind !== null);
    if (kinds.every((kind) => kind === "holiday") && !name && !link && !linkName && (!typed || kinds.length)) return;
    if (!day) return void undated.push(header + index + 2);

    const real = kinds.filter((kind) => kind !== "holiday");
    const guess = typeOf(`${name} ${linkName}`);
    const fallback: PostType = typed && !kinds.length ? "other" : guess && guess !== "holiday" ? guess : "post";
    // "Reel | Carousel" with two topics on one row is two posts.
    const parts = name.split(/\s*[|/]\s*|\n+/).map(tidy).filter(Boolean);
    const split = real.length > 1 && parts.length === real.length;
    const whole = name || linkName || (typed && !kinds.length ? typed : "");
    const first = tidy(whole.split("\n")[0]);
    const long = whole.length > 200 || whole.includes("\n");
    const person = tidy(cell("person").text).replace(/[\s/]+$/, "");
    for (const [at, type] of (split ? real : [real[0] ?? fallback]).entries())
      posts.push({
        row: header + index + 2,
        date: day,
        type,
        topic: split ? parts[at].slice(0, 200) : (first.length > 200 ? `${first.slice(0, 197)}...` : first) || null,
        caption: long && !split ? whole.slice(0, 5000) : null,
        madeBy: person ? nameCase(person).slice(0, 120) : null,
        posted: isTicked(cell("done")),
        liveUrl: link && !isDrive(link) ? link : null,
        assetUrl: link && isDrive(link) ? link : null,
      });
  });
  if (!posts.length) return null;

  const months = monthsOf(days, markers, posts.map((post) => post.date), today);
  const newest = months.findLast((month) => month.status !== "draft") ?? months.at(-1)!;
  const pack: Package = {};
  for (const post of posts) if (post.date >= newest.start && post.date < newest.end) pack[post.type] = Math.min(200, (pack[post.type] ?? 0) + 1);
  const generic = /^sheet\s*\d*$/i.test(grid.name.trim());
  return {
    // "Brand 2026" is the client Brand, so next year's tab finds the same client.
    name: tidy(generic ? fileName.replace(/\.\w+$/, "") : grid.name.replace(/\s+20\d\d\s*$/, "")).slice(0, 160),
    ended: newest.status === "completed" && (Boolean(grid.hidden) || daysBetween(newest.end, today) > 45),
    months,
    posts,
    package: pack,
    billingDay: Number(newest.end.slice(8)),
    undated,
    from: days.reduce((a, b) => (a < b ? a : b)),
    to: days.reduce((a, b) => (a > b ? a : b)),
    wrongDays,
  };
}

/** Finds the team member behind a name such as "Dev / Zoya". Only a clear match counts. */
export function personFor(madeBy: string | null, people: { id: string; name: string }[]): string | null {
  const first = tidy((madeBy ?? "").split("/")[0]);
  if (!first) return null;
  const exact = people.filter((person) => sameName(person.name, first));
  const found = exact.length ? exact : people.filter((person) => plain(person.name.split(" ")[0]) === plain(first.split(" ")[0]));
  return found.length === 1 ? found[0].id : null;
}

/** Old posts nobody ticked: they were never posted, or someone forgot the tick. */
export type OldUnticked = "cancelled" | "posted";
export function statusOf(post: CalendarPost, calendar: Calendar, today: string, old: OldUnticked) {
  if (post.posted) return "posted" as const;
  const month = calendar.months.find((item) => post.date >= item.start && post.date < item.end);
  // Only a tick means posted. What an old post without one was, the person importing decides.
  if (month ? month.status === "completed" : post.date < today) return old;
  return post.assetUrl || post.liveUrl ? ("internal_review" as const) : ("idea" as const);
}

// The request --------------------------------------------------------------------

const words = (max: number) => z.string().trim().max(max).nullable();
const address = z.url({ protocol: /^https$/ }).max(1100).nullable();
export const calendarImportSchema = z.object({
  clients: z
    .array(
      z.object({
        id: z.uuid().nullable(),
        name: z.string().trim().min(1).max(160),
        ended: z.boolean(),
        billingDay: z.number().int().min(1).max(31),
        package: packageSchema,
        from: date,
        to: date,
        months: z.array(z.object({ start: date, end: date, status: z.enum(["completed", "active", "draft"]) }).refine((month) => month.end > month.start && daysBetween(month.start, month.end) <= 92)).min(1).max(60),
        rows: z
          .array(
            z.object({
              type: z.enum(POST_TYPES),
              date,
              topic: words(200),
              caption: words(5000),
              madeBy: words(120),
              assigneeId: z.uuid().nullable(),
              status: z.enum(["idea", "internal_review", "posted", "cancelled"]),
              liveUrl: address,
              assetUrl: address,
            }),
          )
          .min(1)
          .max(3000),
      }),
    )
    .min(1)
    .max(200),
});
export type CalendarImport = z.input<typeof calendarImportSchema>;
export type CalendarResult = { added: number; updated: number; skipped: number; removed: number };

export const calendarRequest = (calendars: { calendar: Calendar; id: string | null }[], people: { id: string; name: string }[], old: OldUnticked, today: string): CalendarImport => ({
  clients: calendars.map(({ calendar, id }) => ({
    id,
    name: calendar.name,
    ended: calendar.ended,
    billingDay: calendar.billingDay,
    package: calendar.package,
    from: calendar.from,
    to: calendar.to,
    months: calendar.months,
    rows: calendar.posts.map((post) => ({
      type: post.type,
      date: post.date,
      topic: post.topic,
      caption: post.caption,
      madeBy: post.madeBy,
      assigneeId: personFor(post.madeBy, people),
      status: statusOf(post, calendar, today, old),
      liveUrl: post.liveUrl,
      assetUrl: post.assetUrl,
    })),
  })),
});
/** The same request in database field names. */
export const calendarArgs = (client: z.output<typeof calendarImportSchema>["clients"][number]) => [
  client.id,
  client.name,
  client.ended,
  client.billingDay,
  JSON.stringify(client.package),
  JSON.stringify(client.months.map((month) => ({ start_date: month.start, end_date: month.end, status: month.status }))),
  JSON.stringify(
    client.rows.map(({ madeBy, assigneeId, liveUrl, assetUrl, ...row }) => ({ ...row, made_by: madeBy, assignee_id: assigneeId, live_url: liveUrl, asset_url: assetUrl })),
  ),
  client.from,
  client.to,
];
