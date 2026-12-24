import { describe, expect, test } from "vitest";
import * as XLSX from "xlsx";
import { readFile } from "../../src/lib/read-file";
import { CONTENT_FIELDS, guessOrder, lacksYear, matchColumns, missingMonths, PAYMENT_FIELDS, readAdvance, readContent, readDate, readPayments, readType, type ContentAnswers } from "../../src/lib/sheet";

const cell = (text: string) => ({ text });
const answers: ContentAnswers = { order: "dmy", year: 2026, types: {}, rows: {}, people: {}, months: [], skipMonthless: false };
const existing = { cycles: [{ start: "2026-11-12", end: "2026-12-12" }], posts: [] };

/** An invented sheet in the layout from the PRD, saved as a real Excel file and read back. */
async function contentFile() {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Lantern Tea, December"],
    ["DAY", "DATE", "POST TYPE", "CONTENT", "POST LINK", "CREATED BY", "UPDATE"],
    ["Sun", 0, " Reel ", "Tea ceremony", "1 Dec", "Dev  Nair", true],
    ["Mon", 0, "Holiday", "", "", "", false],
    ["Tue", 0, "", "", "", "", false],
    ["Wed", 0, "Post", "New blend", "see below", "zoya", false],
    ["Thu", 0, "Holiday", "Festival greeting", "", "", false],
    ["Fri", 0, "Collab", "With the bakery", "", "", false],
    ["Fri", 0, "Post", "First line\nThe rest of the caption", "", "", false],
  ]);
  // Real date cells, one a day from 1 Dec 2026.
  for (let row = 3; row <= 9; row++) sheet[`B${row}`] = { t: "n", v: 46357 + row - 3, z: "d mmm" };
  sheet.E3.l = { Target: "https://www.instagram.com/p/demo/?a=1&b=2" };
  sheet.E9 = { t: "s", v: "Post", f: 'HYPERLINK("https://example.com/x","Post")' };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Lantern Tea");
  return new File([XLSX.write(book, { type: "array", bookType: "xlsx" })], "demo.xlsx");
}

describe("content sheet", () => {
  test("reads a real Excel file: hidden links, ticks, holidays and empty rows", async () => {
    const [grid] = await readFile(await contentFile());
    const { header, columns } = matchColumns(grid, CONTENT_FIELDS);
    expect(header).toBe(1);
    expect(columns).toEqual({ date: 1, type: 2, topic: 3, link: 4, person: 5, done: 6 });
    const { rows, empty } = readContent(grid, header, columns, answers, existing);
    expect(empty).toBe(2);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ row: 3, date: "2026-12-01", type: "reel", topic: "Tea ceremony", link: "https://www.instagram.com/p/demo/?a=1&b=2", person: "Dev Nair", ticked: true, lostLink: false });
    expect(rows[1]).toMatchObject({ date: "2026-12-04", ticked: false, link: null, lostLink: true });
    expect(rows[2]).toMatchObject({ topic: "Festival greeting", problem: "untyped" });
    expect(rows[3]).toMatchObject({ typeWords: "Collab", problem: "type" });
    expect(rows[4]).toMatchObject({ topic: "First line", caption: "First line\nThe rest of the caption", link: "https://example.com/x" });
  });

  test("answers settle unknown types, repeats and dates outside every month", async () => {
    const [grid] = await readFile(await contentFile());
    const { header, columns } = matchColumns(grid, CONTENT_FIELDS);
    const known = { cycles: [{ start: "2026-12-01", end: "2026-12-05" }], posts: [{ date: "2026-12-01", type: "reel" as const, topic: "tea  CEREMONY" }] };
    const read = (more: Partial<ContentAnswers>) => readContent(grid, header, columns, { ...answers, types: { collab: "post" }, rows: { 7: "story" }, ...more }, known).rows;
    expect(read({}).map((row) => row.problem ?? row.skipped)).toEqual(["repeat", undefined, "month", "month", "month"]);
    expect(read({ rows: { 3: "keep", 7: "skip" }, skipMonthless: true }).map((row) => row.problem ?? row.skipped)).toEqual([undefined, undefined, "chosen", "month", "month"]);
    expect(read({ months: [{ start: "2026-12-05", end: "2027-01-05" }] }).filter((row) => row.problem)).toEqual([]);
  });

  test("the same row twice in one file is a repeat", () => {
    const row = [cell("12/11/2026"), cell("Post"), cell("Same")];
    const { rows } = readContent({ name: "", rows: [[], row, row] }, 0, { date: 0, type: 1, topic: 2, link: -1, person: -1, done: -1 }, answers, existing);
    expect(rows.map((item) => item.skipped)).toEqual([undefined, "repeat"]);
  });

  test("a CSV file works, with dates read as typed", async () => {
    const [grid] = await readFile(new File(['DATE,POST TYPE,CONTENT,UPDATE\n05/12/2026,Post,"Café, open",TRUE\n'], "x.csv"));
    const { header, columns } = matchColumns(grid, CONTENT_FIELDS);
    expect(readContent(grid, header, columns, answers, existing).rows[0]).toMatchObject({ date: "2026-12-05", topic: "Café, open", ticked: true });
  });

  test("types", () => {
    expect(["Post", " REELS", "Carousel ", "stories", "National Holiday", "", "Video"].map(readType)).toEqual(["post", "reel", "carousel", "story", "holiday", "", null]);
  });

  test("missing months are whole, keep the billing day, and never overlap", () => {
    const cycles = [{ start: "2026-12-12", end: "2027-01-12" }];
    expect(missingMonths(["2026-10-13", "2026-11-11", "2026-12-01", "2026-12-20", "2027-02-01"], cycles, 12, "2026-12-24")).toEqual([
      { start: "2026-10-12", end: "2026-11-12" },
      { start: "2026-11-12", end: "2026-12-12" },
    ]);
    expect(missingMonths(["2026-02-15"], [{ start: "2026-03-10", end: "2026-04-10" }], 31, "2026-12-24")).toEqual([{ start: "2026-01-31", end: "2026-02-28" }]);
    expect(missingMonths(["2026-03-05"], [{ start: "2026-03-10", end: "2026-04-10" }], 31, "2026-12-24")).toEqual([{ start: "2026-02-28", end: "2026-03-10" }]);
  });
});

describe("dates", () => {
  test("every way of writing a date", () => {
    for (const text of ["2026-12-01", "01/12/2026", "1-12-26", "1.12.2026", "1 Dec 2026", "1st December 2026", "Dec 1, 2026", "Tue, 1 Dec", "1-Dec", "01-Dec-26"])
      expect(readDate(cell(text), "dmy", 2026), text).toBe("2026-12-01");
    expect(readDate(cell("12/01/2026"), "mdy", 2026)).toBe("2026-12-01");
    for (const text of ["", "31/02/2026", "soon", "13", "1 Foo 2026"]) expect(readDate(cell(text), "dmy", 2026), text).toBeNull();
  });
  test("a day above 12 settles the order, otherwise the person is asked", () => {
    expect(guessOrder([cell("05/12/2026"), cell("25/12/2026")])).toMatchObject({ order: "dmy", certain: true });
    expect(guessOrder([cell("12/05/2026"), cell("12/25/2026")])).toMatchObject({ order: "mdy", certain: true });
    expect(guessOrder([cell("05/12/2026")])).toMatchObject({ order: "dmy", certain: false });
    expect(guessOrder([cell("1 Dec"), { text: "x", date: "2026-12-01" }])).toBeNull();
  });
  test("notices a missing year", () => {
    expect([cell("1 Dec"), cell("1 Dec 2026"), cell("x")].map(lacksYear)).toEqual([true, false, false]);
  });
});

describe("payment sheet", () => {
  const rows = [
    ["Client Name", "Starting Date", "End Date", "Payment Recive Date", "Advance Payment", "Advance payment date"],
    ["NOVEMBER", "", "", "", "", ""],
    ["", "DECEMBER", "", "", "", ""],
    ["Cedar Cafe", "12/11/2026", "12/12/2026", "14/11/2026", "50%", "10/11/2026"],
    ["", "", "", "", "", ""],
    ["Willow Spa", "1 Dec 2026", "31 Dec 2026", "", "₹5,000", "1 Dec 2026"],
    ["Fern Gym", "5 Dec 2026", "", "pending", "later", ""],
  ].map((row) => row.map(cell));
  test("skips month headings, reads advances, and fixes last-day end dates", () => {
    const grid = { name: "", rows };
    const { header, columns } = matchColumns(grid, PAYMENT_FIELDS);
    const { rows: found, ignored } = readPayments(grid, header, columns, "dmy", 2026);
    expect(ignored).toEqual(["NOVEMBER", "DECEMBER"]);
    expect(found).toEqual([
      { row: 4, client: "Cedar Cafe", start: "2026-11-12", end: "2026-12-12", received: "2026-11-14", advance: { share: 0.5 }, advanceDate: "2026-11-10", unread: [] },
      { row: 6, client: "Willow Spa", start: "2026-12-01", end: "2027-01-01", received: null, advance: { paise: 500000 }, advanceDate: "2026-12-01", unread: [] },
      { row: 7, client: "Fern Gym", start: "2026-12-05", end: "2027-01-05", received: null, advance: null, advanceDate: null, unread: ["advance", "received"] },
    ]);
  });
  test("a cell formatted as a percentage", () => {
    expect(readAdvance({ text: "50%", number: 0.5, percent: true })).toEqual({ share: 0.5 });
    expect(readAdvance({ text: "5000", number: 5000 })).toEqual({ paise: 500000 });
    expect(readAdvance(cell("150%"))).toBeUndefined();
  });
});
