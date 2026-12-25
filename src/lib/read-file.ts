import type { Cell, Grid } from "./sheet";

export const MAX_SHEET_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_COLUMNS = 50;

/** Reads an Excel or CSV file inside the browser. The file itself is never sent anywhere. */
export async function readFile(file: File): Promise<Grid[]> {
  // Loaded only when someone picks a file, because it is large.
  const XLSX = await import("xlsx");
  const csv = /\.csv$/i.test(file.name);
  const book = csv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array", cellNF: true, cellFormula: true, cellHTML: false });
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);

  return book.SheetNames.map((name, index) => {
    const sheet = book.Sheets[name];
    if (!sheet?.["!ref"]) return { name, rows: [] };
    const { e: last } = XLSX.utils.decode_range(sheet["!ref"]);
    const rows: Cell[][] = [];
    for (let r = 0; r <= Math.min(last.r, MAX_ROWS - 1); r++) {
      const row: Cell[] = [];
      for (let c = 0; c <= Math.min(last.c, MAX_COLUMNS - 1); c++) row.push(toCell(sheet[XLSX.utils.encode_cell({ r, c })]));
      rows.push(row);
    }
    // A cell merged downwards, such as one date for two posts, counts for every row it covers.
    for (const { s, e } of sheet["!merges"] ?? [])
      for (let r = s.r + 1; r <= Math.min(e.r, rows.length - 1); r++) if (rows[r]?.[s.c] && rows[s.r]?.[s.c]) rows[r][s.c] = rows[s.r][s.c];
    return { name, rows, hidden: Boolean(book.Workbook?.Sheets?.[index]?.Hidden) };
  }).filter((grid) => grid.rows.some((row) => row.some((cell) => cell.text)));

  function toCell(cell: import("xlsx").CellObject | undefined): Cell {
    if (!cell || cell.v === undefined || cell.t === "e" || cell.t === "z") return { text: "" };
    const made: Cell = { text: cell.t === "s" ? String(cell.v) : (cell.w ?? String(cell.v)) };
    if (cell.t === "b") made.text = cell.v ? "TRUE" : "FALSE";
    if (cell.t === "n" && typeof cell.v === "number") {
      const format = String(cell.z ?? "");
      made.number = cell.v;
      if (format.includes("%")) made.percent = true;
      if (XLSX.SSF.is_date(format) && cell.v >= 1000) {
        const { y, m, d } = XLSX.SSF.parse_date_code(cell.v, { date1904 });
        made.date = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      } else if (!made.percent) made.text = String(cell.v);
    }
    // Both ways a sheet can hide an address behind words: a link on the cell, or a HYPERLINK formula.
    const target = cell.l?.Target ?? cell.f?.match(/^HYPERLINK\(\s*"([^"]+)"/i)?.[1];
    if (target) made.link = target.replace(/&amp;/g, "&");
    return made;
  }
}

/** Saves rows as an Excel file on this person's computer. */
export async function saveFile(name: string, sheet: string, rows: (string | number | Date | null)[][], widths: number[]) {
  const XLSX = await import("xlsx");
  const page = XLSX.utils.aoa_to_sheet(rows);
  page["!cols"] = widths.map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, page, sheet);
  XLSX.writeFile(book, name);
}
