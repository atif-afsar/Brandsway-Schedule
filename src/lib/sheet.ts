import { cycleEnd } from "./cycles";
import { addDays, isDate } from "./dates";
import { parseMoney } from "./money";

/** One cell of a spreadsheet, reduced to what an import needs. */
export type Cell = { text: string; date?: string; link?: string; number?: number; percent?: boolean };
export type Grid = { name: string; rows: Cell[][]; hidden?: boolean };

const NOTHING: Cell = { text: "" };
export const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
export const tidy = (value: string) => value.replace(/\s+/g, " ").trim();

// Columns ---------------------------------------------------------------------

export const CONTENT_FIELDS = {
  date: { name: "Date", required: true, words: ["date", "publishdate", "postdate", "postingdate"] },
  type: { name: "Post type", required: true, words: ["posttype", "type", "contenttype", "format"] },
  topic: { name: "Content", required: true, words: ["content", "postcontent", "topic", "title", "caption", "contenttopic", "idea"] },
  link: { name: "Post link", required: false, words: ["postlink", "link", "url", "livelink", "postreellink", "reellink", "postreel", "post"] },
  person: { name: "Created by", required: false, words: ["createdby", "creator", "assignedto", "madeby", "designer"] },
  done: { name: "Update", required: false, words: ["update", "updated", "status", "posted", "done", "upload", "uploaded", "updateby"] },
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
    const columns = Object.fromEntries(keys.map((key) => [key, heads.findIndex((head) => fields[key].words.includes(head) || (head.startsWith("updateby") && fields[key].words.includes("updateby")))])) as Columns<K>;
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
