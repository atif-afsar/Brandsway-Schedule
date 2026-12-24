import { cycleEnd, POST_TYPES, type PostType } from "./cycles";
import { addDays, isDate } from "./dates";
import { parseMoney } from "./money";

/** One cell of a spreadsheet, reduced to what an import needs. */
export type Cell = { text: string; date?: string; link?: string; number?: number; percent?: boolean };
export type Grid = { name: string; rows: Cell[][] };

const NOTHING: Cell = { text: "" };
export const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
export const tidy = (value: string) => value.replace(/\s+/g, " ").trim();

// Columns ---------------------------------------------------------------------

export const CONTENT_FIELDS = {
  date: { name: "Date", required: true, words: ["date", "publishdate", "postdate", "postingdate"] },
  type: { name: "Post type", required: true, words: ["posttype", "type", "contenttype", "format"] },
  topic: { name: "Content", required: true, words: ["content", "topic", "title", "caption", "contenttopic", "idea"] },
  link: { name: "Post link", required: false, words: ["postlink", "link", "url", "livelink"] },
  person: { name: "Created by", required: false, words: ["createdby", "creator", "assignedto", "madeby", "designer"] },
  done: { name: "Update", required: false, words: ["update", "updated", "status", "posted", "done"] },
} as const;
export const PAYMENT_FIELDS = {
  client: { name: "Client name", required: true, words: ["clientname", "client", "name", "brand", "brandname"] },
  start: { name: "Starting date", required: true, words: ["startingdate", "startdate", "start", "from"] },
  end: { name: "End date", required: false, words: ["enddate", "endingdate", "end", "to", "renewaldate"] },
  received: { name: "Payment received date", required: false, words: ["paymentrecivedate", "paymentreceivedate", "paymentreceiveddate", "paymentreciveddate", "paymentdate", "receiveddate"] },
  advance: { name: "Advance payment", required: false, words: ["advancepayment", "advance", "advanceamount"] },
  advanceDate: { name: "Advance payment date", required: false, words: ["advancepaymentdate", "advancedate"] },
} as const;
export type ContentField = keyof typeof CONTENT_FIELDS;
export type PaymentField = keyof typeof PAYMENT_FIELDS;
type Fields<K extends string> = Record<K, { name: string; required: boolean; words: readonly string[] }>;
/** Column numbers, or -1 when the sheet has no such column. */
export type Columns<K extends string> = Record<K, number>;

/** Finds the heading row near the top, and which column is which. */
export function matchColumns<K extends string>(grid: Grid, fields: Fields<K>): { header: number; columns: Columns<K> } {
  const keys = Object.keys(fields) as K[];
  let best = { header: 0, columns: Object.fromEntries(keys.map((key) => [key, -1])) as Columns<K>, found: 0 };
  grid.rows.slice(0, 25).forEach((row, header) => {
    const heads = row.map((cell) => plain(cell.text));
    const columns = Object.fromEntries(keys.map((key) => [key, heads.findIndex((head) => fields[key].words.includes(head))])) as Columns<K>;
    const found = keys.filter((key) => columns[key] >= 0).length;
    if (found > best.found) best = { header, columns, found };
  });
  return best;
}
export const headings = (grid: Grid, header: number) => (grid.rows[header] ?? []).map((cell, index) => tidy(cell.text) || `Column ${index + 1}`);

// Dates -----------------------------------------------------------------------

export type DayOrder = "dmy" | "mdy";
const NUMERIC = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{2}|\d{4})$/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function build(year: number, month: number, day: number): string | null {
  const date = `${year < 100 ? 2000 + year : year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isDate(date) ? date : null;
}
/** Reads a date cell or typed text. `year` completes dates such as "1 Dec". */
export function readDate(cell: Cell, order: DayOrder, year: number): string | null {
  if (cell.date) return cell.date;
  const value = tidy(cell.text).replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*[,\s]+/i, "").replace(/(\d)(st|nd|rd|th)\b/i, "$1");
  if (isDate(value)) return value;
  const numbers = value.match(NUMERIC);
  if (numbers) {
    const [first, second, last] = numbers.slice(1).map(Number);
    return order === "dmy" ? build(last, second, first) : build(last, first, second);
  }
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  const dayFirst = value.match(/^(\d{1,2})[\s\-/.]*([a-z]{3,9})\.?(?:[\s,\-/.]*(\d{4}|\d{2}))?$/i);
  if (dayFirst) return build(dayFirst[3] ? Number(dayFirst[3]) : year, month(dayFirst[2]), Number(dayFirst[1]));
  const monthFirst = value.match(/^([a-z]{3,9})\.?[\s\-/.]*(\d{1,2})(?:[\s,\-/.]+(\d{4}|\d{2}))?$/i);
  if (monthFirst) return build(monthFirst[3] ? Number(monthFirst[3]) : year, month(monthFirst[1]), Number(monthFirst[2]));
  return null;
}

/**
 * Typed dates such as 05/12/2026 can be read two ways. A day above 12 anywhere settles it.
 * Null means the sheet has no such dates.
 */
export function guessOrder(cells: Cell[]): { order: DayOrder; certain: boolean; sample: Cell } | null {
  const typed = cells.filter((cell) => !cell.date && NUMERIC.test(tidy(cell.text)));
  if (!typed.length) return null;
  const parts = typed.map((cell) => tidy(cell.text).match(NUMERIC)!.slice(1, 3).map(Number));
  const dayFirst = parts.some(([first]) => first > 12);
  const monthFirst = parts.some(([, second]) => second > 12);
  return { order: monthFirst && !dayFirst ? "mdy" : "dmy", certain: dayFirst !== monthFirst, sample: typed[0] };
}
/** True when a date is written without its year. */
export const lacksYear = (cell: Cell) => !cell.date && readDate(cell, "dmy", 2024) !== null && readDate(cell, "dmy", 2024) !== readDate(cell, "dmy", 2028);

// Content sheet (PRD section 9.1) ------------------------------------------------

export function readType(value: string): PostType | "holiday" | "" | null {
  const word = plain(value).replace(/s$/, "");
  if (!word) return "";
  if (word.includes("holiday")) return "holiday";
  if (word === "storie") return "story";
  if (word === "staticpost" || word === "static") return "post";
  return POST_TYPES.find((type) => type === word) ?? null;
}
const TICKED = ["true", "yes", "done", "posted", "y", "1", "uploaded", "completed", "live"];
export const isTicked = (cell: Cell) => TICKED.includes(plain(cell.text)) || /[✓✔☑✅]/.test(cell.text);

/** The cell's real web address, never just its words. */
export function readLink(cell: Cell): string | null {
  const address = (cell.link ?? cell.text).trim().replace(/^http:\/\//i, "https://");
  if (!/^https:\/\/\S+$/i.test(address) || address.length > 1000) return null;
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

export type Existing = { cycles: { start: string; end: string }[]; posts: { date: string; type: PostType; topic: string | null }[] };
export type ContentAnswers = {
  order: DayOrder;
  year: number;
  /** Meaning of type words the app does not know. */
  types: Record<string, PostType | "skip">;
  /** Row-by-row choices: a type for rows without one, or skip. */
  rows: Record<number, PostType | "skip" | "keep">;
  /** Name as tidied text, to a person or nobody. */
  people: Record<string, string | null>;
  /** What to do with posts before today that were never ticked. */
  past?: "posted" | "cancelled" | "idea";
  /** Past months to add, as "start|end". */
  months: { start: string; end: string }[];
  /** Skip rows that no month covers. */
  skipMonthless: boolean;
};
export type ContentRow = {
  /** Row number as the spreadsheet shows it. */
  row: number;
  date: string | null;
  type: PostType | null;
  topic: string | null;
  caption: string | null;
  link: string | null;
  person: string;
  ticked: boolean;
  typeWords: string;
  /** Why it cannot be saved yet, or why it is left out. */
  problem?: "date" | "type" | "untyped" | "month";
  skipped?: "holiday" | "repeat" | "chosen" | "month";
  /** A link cell with words but no address behind them. */
  lostLink: boolean;
  repeat: boolean;
};

const sameTopic = (a: string | null, b: string | null) => tidy(a ?? "").toLowerCase() === tidy(b ?? "").toLowerCase();

export function readContent(grid: Grid, header: number, columns: Columns<ContentField>, answers: ContentAnswers, existing: Existing): { rows: ContentRow[]; empty: number } {
  const rows: ContentRow[] = [];
  let empty = 0;
  const seen: Existing["posts"] = [...existing.posts];
  const months = [...existing.cycles, ...answers.months];
  for (let index = header + 1; index < grid.rows.length; index++) {
    const cell = (field: ContentField) => grid.rows[index][columns[field]] ?? NOTHING;
    const words = cell("topic").text.trim();
    const typeWords = tidy(cell("type").text);
    const link = readLink(cell("link"));
    const holiday = readType(typeWords) === "holiday";
    const hasContent = Boolean(words || link);
    // A date or an unticked box alone is an empty row.
    if (!hasContent && (!typeWords || holiday)) {
      empty++;
      continue;
    }
    const number = index + 1;
    const choice = answers.rows[number];
    const date = readDate(cell("date"), answers.order, answers.year);
    const known = readType(typeWords);
    const mapped = known === null ? answers.types[plain(typeWords)] : undefined;
    const type = choice && choice !== "skip" && choice !== "keep" ? choice : known && known !== "holiday" ? known : mapped && mapped !== "skip" ? mapped : null;
    // A long cell is really a caption. Its first line becomes the topic.
    const first = tidy(words.split("\n")[0]);
    const long = words.length > 200 || words.includes("\n");
    const row: ContentRow = {
      row: number,
      date,
      type,
      topic: (first.length > 200 ? `${first.slice(0, 197)}...` : first) || null,
      caption: long ? words.slice(0, 5000) : null,
      link,
      person: tidy(cell("person").text),
      ticked: isTicked(cell("done")),
      typeWords,
      lostLink: !link && Boolean(cell("link").text.trim()),
      repeat: false,
    };
    if (choice === "skip" || mapped === "skip") row.skipped = "chosen";
    else if (!type) row.problem = known === null ? "type" : "untyped";
    else if (!date) row.problem = "date";
    else {
      row.repeat = seen.some((post) => post.date === date && post.type === type && sameTopic(post.topic, row.topic));
      if (row.repeat && choice !== "keep") row.skipped = "repeat";
      else if (!months.some((month) => date >= month.start && date < month.end)) {
        if (answers.skipMonthless) row.skipped = "month";
        else row.problem = "month";
      }
      if (!row.skipped) seen.push({ date, type, topic: row.topic });
    }
    rows.push(row);
  }
  return { rows, empty };
}

/** Whole past months that would cover these dates, counted back from the client's first month. */
export function missingMonths(dates: string[], cycles: { start: string; end: string }[], billingDay: number, today: string): { start: string; end: string }[] {
  const made: { start: string; end: string }[] = [];
  const covered = (date: string) => [...cycles, ...made].some((month) => date >= month.start && date < month.end);
  const last = cycles.map((cycle) => cycle.start).sort().at(-1);
  for (const date of [...dates].sort()) {
    if (covered(date) || (last && date >= last)) continue;
    // Start from the billing day on or before this date, then trim to fit between the months around it.
    let start = `${date.slice(0, 8)}01`;
    const day = (month: string) => cycleEnd(addDays(`${month.slice(0, 8)}01`, -1).slice(0, 8) + "01", billingDay);
    start = day(start);
    if (start > date) start = day(addDays(`${date.slice(0, 8)}01`, -1));
    let end = cycleEnd(start, billingDay);
    for (const month of [...cycles, ...made]) {
      if (month.end <= date && month.end > start) start = month.end;
      if (month.start > date && month.start < end) end = month.start;
    }
    if (end <= today) made.push({ start, end });
  }
  return made;
}

// Payment sheet (PRD section 9.2) --------------------------------------------------

export type PaymentRow = {
  row: number;
  client: string;
  start: string | null;
  /** The renewal date: the first day after the month. */
  end: string | null;
  received: string | null;
  advanceDate: string | null;
  /** Paise, or a share of the price such as 0.5. */
  advance: { paise: number } | { share: number } | null;
  /** Cells with words that could not be understood. */
  unread: PaymentField[];
};

export function readAdvance(cell: Cell): PaymentRow["advance"] | undefined {
  const value = tidy(cell.text);
  if (!value || /^(no|nil|none|n\/?a|-)$/i.test(value)) return null;
  const share = value.match(/^(\d{1,3}(?:\.\d+)?)\s*%/);
  if (cell.percent && cell.number !== undefined) return cell.number > 0 && cell.number <= 1 ? { share: cell.number } : undefined;
  if (share) return Number(share[1]) > 0 && Number(share[1]) <= 100 ? { share: Number(share[1]) / 100 } : undefined;
  const paise = parseMoney(value.replace(/^(rs\.?|inr)\s*/i, "").replace(/\/-$/, ""));
  return paise ? { paise } : paise === 0 ? null : undefined;
}

export function readPayments(grid: Grid, header: number, columns: Columns<PaymentField>, order: DayOrder, year: number): { rows: PaymentRow[]; ignored: string[] } {
  const rows: PaymentRow[] = [];
  const ignored: string[] = [];
  for (let index = header + 1; index < grid.rows.length; index++) {
    const cell = (field: PaymentField) => grid.rows[index][columns[field]] ?? NOTHING;
    const client = tidy(cell("client").text);
    const others = (["start", "end", "received", "advance", "advanceDate"] as const).filter((field) => cell(field).text.trim());
    if (!client && !others.length) continue;
    // A merged heading such as NOVEMBER, or a repeated heading row.
    const heading = !others.length || (!client && others.length === 1 && !readDate(cell(others[0]), order, year)) || others.every((field) => cell(field).text === cell("client").text) || plain(cell("start").text) === plain(PAYMENT_FIELDS.start.name);
    if (heading) {
      ignored.push(client || tidy(cell(others[0]).text));
      continue;
    }
    const unread: PaymentField[] = [];
    const date = (field: "start" | "end" | "received" | "advanceDate") => {
      const found = readDate(cell(field), order, year);
      if (!found && cell(field).text.trim()) unread.push(field);
      return found;
    };
    const start = date("start");
    let end = date("end");
    if (start) {
      const usual = cycleEnd(start);
      // Some sheets give the last day of the month instead of the renewal date.
      if (!end || end === addDays(usual, -1)) end = usual;
    }
    const advance = readAdvance(cell("advance"));
    if (advance === undefined) unread.push("advance");
    rows.push({ row: index + 1, client, start, end, received: date("received"), advanceDate: date("advanceDate"), advance: advance ?? null, unread });
  }
  return { rows, ignored };
}
export const sameName = (a: string, b: string) => plain(a) === plain(b);
