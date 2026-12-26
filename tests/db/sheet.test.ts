import { describe, expect, test } from "vitest";
import * as XLSX from "xlsx";
import { readFile } from "../../src/lib/read-file";
import { personFor, readCalendar, statusOf, typeOf } from "../../src/lib/calendar";
import { guessOrder, lacksYear, matchColumns, PAYMENT_FIELDS, readAdvance, readDate, readPayments } from "../../src/lib/sheet";

const cell = (text: string) => ({ text });
const now = "2026-12-24";

/** An invented workbook, typed as untidily as real ones are. */
async function workbook() {
  const book = XLSX.utils.book_new();
  const add = (name: string, start: string, rows: (string | boolean)[][], heads = ["Day", "Date", "Content Type", "Post Content ", "Post / Reel Link", "Created by", "Update by Dev"]) => {
    const sheet = XLSX.utils.aoa_to_sheet([heads, ...rows.map((row) => ["", "", ...row])]);
    const first = Date.parse(`${start}T00:00:00Z`) / 86_400_000 + 25569;
    let day = 0;
    rows.forEach((row, index) => {
      if (!/month/i.test(String(row[1]))) sheet[`B${index + 2}`] = { t: "n", v: first + day++, z: "d mmm" };
      const link = String(row[2]).match(/^(.*)>(.*)$/);
      if (link) sheet[`E${index + 2}`] = { t: "s", v: link[1], l: { Target: link[2] } };
    });
    XLSX.utils.book_append_sheet(book, sheet, name);
  };
  const drive = "https://drive.google.com/file/d/demo/view";
  add("Lantern Tea", "2026-12-10", [
    ["", "Month Start", "", "", ""],
    [" Reel ", "Tea ceremony", `10 Dec>${drive}`, "DEV  NAIR", true],
    ["Hoilday", "", "", "", ""],
    ["Crousel", "First line\nThe rest", "", "zoya", "    Uploaded"],
    ["Reel | Carousel", "One / Two", `13 Dec / 13 Dec>${drive}`, "Zoya / Dev", false],
    ["", "GAP", "", "", ""],
    ["", "bakery reel", "15 Dec>https://www.instagram.com/reel/demo/", "", false],
    ["Motion Graphic", "", "", "", false],
    ["Post", "", "--", "", false],
  ]);
  add("Old Brand 2025", "2026-08-20", [["Static post", "Hello", "", "", false], ["", "", `21 Aug>${drive}`, "", false], ...Array.from({ length: 60 }, () => ["", "", "", "", ""]), ["", "New Month", "", "", ""], ["Reel", "", "", "", true]]);
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Hello"]]), "Notes");
  book.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }, { Hidden: 0 }] };
  return new File([XLSX.write(book, { type: "array", bookType: "xlsx" })], "demo.xlsx");
}

describe("content calendars", () => {
  test("a whole workbook is understood without asking anything", async () => {
    const grids = await readFile(await workbook());
    const [tea, old, notes] = grids.map((grid) => readCalendar(grid, "demo.xlsx", now));
    expect(notes).toBeNull();
    expect(tea).toMatchObject({ name: "Lantern Tea", ended: false, billingDay: 10, undated: [], wrongDays: [], from: "2026-12-10", to: "2026-12-17", package: { reel: 3, carousel: 2, other: 1, post: 1 } });
    expect(tea!.months).toEqual([{ start: "2026-12-10", end: "2027-01-10", status: "active" }]);
    expect(tea!.posts.map((post) => [post.date.slice(8), post.type, post.topic, post.madeBy, statusOf(post, tea!, now, "cancelled")])).toEqual([
      ["10", "reel", "Tea ceremony", "Dev Nair", "posted"],
      ["12", "carousel", "First line", "Zoya", "posted"],
      ["13", "reel", "One", "Zoya / Dev", "internal_review"],
      ["13", "carousel", "Two", "Zoya / Dev", "internal_review"],
      ["15", "reel", "bakery reel", null, "internal_review"],
      ["16", "other", "Motion Graphic", null, "idea"],
      ["17", "post", null, null, "idea"],
    ]);
    expect(tea!.posts[1].caption).toBe("First line\nThe rest");
    // A design in Drive is not the live post.
    expect(tea!.posts[0]).toMatchObject({ liveUrl: null, assetUrl: "https://drive.google.com/file/d/demo/view" });
    expect(tea!.posts[4]).toMatchObject({ liveUrl: "https://www.instagram.com/reel/demo/", assetUrl: null });

    expect(old).toMatchObject({ name: "Old Brand", ended: true });
    expect(old!.months.map((month) => month.status)).toEqual(["completed", "completed"]);
    expect(old!.posts.map((post) => statusOf(post, old!, now, "cancelled"))).toEqual(["cancelled", "cancelled", "posted"]);
  });

  test("days that run over a month stay in it, and later work goes to the next one", () => {
    const sheet = (days: string[]) => ({ name: "Brand", rows: [[cell("Date"), cell("Type")], ...days.map((day) => [cell(day), cell("Post")])] });
    expect(readCalendar(sheet(["2026-11-30", "2027-01-01"]), "", now)!.months).toEqual([{ start: "2026-11-30", end: "2027-01-02", status: "active" }]);
    expect(readCalendar(sheet(["2026-11-04", "2026-12-20", "2027-01-20"]), "", now)!.months.map((month) => `${month.start} ${month.status}`)).toEqual(["2026-11-04 completed", "2026-12-04 active", "2027-01-04 draft"]);
  });

  test("a day name that does not fit its date is pointed out", () => {
    const rows = [["Day", "Date", "Type"], ["Thursday", "2026-11-06", "Post"], ["Saturday", "2026-11-07", "Post"]].map((row) => row.map(cell));
    expect(readCalendar({ name: "Brand", rows }, "", now)!.wrongDays).toEqual(["Row 2 says Thursday, but 6 Nov 2026 is a Friday"]);
  });

  test("a CSV file takes the client's name from the file", async () => {
    const [grid] = await readFile(new File(['DATE,POST TYPE,CONTENT,UPDATE\n05/12/2026,Post,"Café, open",TRUE\n'], "Corner Cafe.csv"));
    expect(readCalendar(grid, "Corner Cafe.csv", now)).toMatchObject({ name: "Corner Cafe", posts: [{ date: "2026-12-05", topic: "Café, open", posted: true }] });
  });

  test("types and people", () => {
    expect(["Post", " REELS", "Crousel", "stories", "Hoilday", "", "Collab", "Carousel (3 slide)", "STATIC"].map(typeOf)).toEqual(["post", "reel", "carousel", "story", "holiday", null, null, "carousel", "post"]);
    const people = [{ id: "1", name: "Dev Nair" }, { id: "2", name: "Zoya Mirza" }, { id: "3", name: "Zoya Khan" }];
    expect(["DEV NAIR", "Dev / Zoya", "Zoya", "Zoya Khan", "Somebody", null].map((name) => personFor(name, people))).toEqual(["1", "1", null, "3", null, null]);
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
