import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { addDays, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const now = today();
const shot = { animations: "disabled", fullPage: true } as const;
const login = (page: Page, origin: string, who: string) =>
  page.request.post("/api/auth/login", { headers: { origin }, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });
const serial = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000 + 25569;
type Value = string | boolean | { date: string } | { text: string; link: string } | { share: number };
/** A real .xlsx, with date cells and links behind words, like the sheets in use. */
function workbook(tabs: Record<string, Value[][]>) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(tabs)) {
    const sheet = XLSX.utils.aoa_to_sheet(rows.map((row) => row.map((value) => (typeof value === "object" ? "" : value))));
    rows.forEach((row, r) =>
      row.forEach((value, c) => {
        const cell = XLSX.utils.encode_cell({ r, c });
        if (typeof value !== "object") return;
        if ("date" in value) sheet[cell] = { t: "n", v: serial(value.date), z: "d mmm yyyy" };
        else if ("share" in value) sheet[cell] = { t: "n", v: value.share, z: "0%" };
        else sheet[cell] = { t: "s", v: value.text, l: { Target: value.link } };
      }),
    );
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  return { name: "sheet.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from(XLSX.write(book, { type: "buffer", bookType: "xlsx" })) };
}

test("a content sheet is checked, corrected and imported in one go", async ({ page, baseURL }, info) => {
  const name = `Saffron House ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const made = await page.request.post("/api/clients", {
    headers: { origin: baseURL! },
    data: { profile: { name, platforms: ["instagram"], brandColors: [] }, package: { post: 3 }, billing: null, dates: { startDate: addDays(now, -10), endDate: addDays(now, 20) } },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const { id } = await made.json();
  const day = (offset: number) => ({ date: addDays(now, offset) });
  const file = workbook({
    Notes: [["Hello"]],
    [name]: [
      ["DAY", "DATE", "POST TYPE", "CONTENT", "POST LINK", "CREATED BY", "UPDATE"],
      ["Mon", day(-3), " Post ", "Opening offer", { text: "1 Dec", link: "https://www.instagram.com/p/offer/" }, " Dev ", true],
      ["Tue", day(-2), "Holiday", "", "", "", false],
      ["Wed", day(-1), "Reel", "Kitchen tour", "", "Zoya Mirza", false],
      ["Thu", day(1), "", "", "", "", false],
      ["Fri", day(2), "Collab", "With a chef", "soon", "Somebody", false],
      ["Sat", day(3), "Holiday", "Festival wishes", "", "", false],
      ["Sun", day(-25), "Post", "Last month's post", "", "Dev Nair", true],
      ["Mon", "someday", "Post", "No real date", "", "", false],
    ],
  });
  await page.goto("/import");
  await expect(heading(page, "Import")).toBeVisible();
  await checkLayout(page);
  await page.getByLabel("Choose file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(page.getByText("Choose an Excel (.xlsx) or CSV file")).toBeVisible();
  await page.getByLabel("Choose file").setInputFiles(file);
  // The first tab has none of the columns, so it asks. The client's own tab is recognised by its name.
  await expect(page.getByRole("heading", { name: "Match the columns" })).toBeVisible();
  await page.getByLabel("Sheet tab").selectOption({ label: name });
  await expect(page.getByLabel("Which client is this sheet for?")).toHaveValue(id);

  const confirm = page.getByRole("button", { name: /^Import \d+ posts?$/ });
  await expect(page.getByText("5 things left to settle")).toBeVisible();
  await expect(confirm).toBeDisabled();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("questions.png"), ...shot });
  await page.getByRole("radiogroup", { name: "Type for Collab" }).getByText("Reel").click();
  await page.getByLabel("Type for row 7").selectOption("post");
  await page.getByRole("button", { name: "Leave it out" }).click();
  await page.getByRole("radiogroup", { name: "Rows outside the client's months" }).getByText("Add 1 past month").click();
  await page.getByRole("radiogroup", { name: "Past posts that are not ticked" }).getByText("They were cancelled").click();
  await expect(page.getByLabel("Dev", { exact: true }).locator("option:checked")).toHaveText("Dev Nair");
  await expect(page.getByText("2 empty or holiday rows skipped.")).toBeVisible();
  await expect(page.getByText("No web address was found behind the post link in row 6")).toBeVisible();
  await expect(confirm).toHaveText("Import 5 posts");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("ready.png"), ...shot });
  await confirm.click();
  await expect(page.getByRole("heading", { name: `5 posts added to ${name}` })).toBeVisible();

  const posts = (await (await page.request.get(`/api/clients/${id}/import`)).json()) as { posts: { topic: string | null }[]; cycles: unknown[] };
  // Three empty slots: two are used by the sheet's posts and one is left. Two reels and one old post are extra.
  expect(posts.posts).toHaveLength(6);
  expect(posts.cycles).toHaveLength(2);
  await page.getByRole("link", { name: `Open ${name}` }).click();
  await expect(page.getByText("With a chef").or(page.locator('input[value="With a chef"]')).filter({ visible: true }).first()).toBeVisible();

  // The same file again adds nothing by itself.
  await page.goto("/import");
  await page.getByLabel("Choose file").setInputFiles(file);
  await page.getByLabel("Sheet tab").selectOption({ label: name });
  await expect(page.getByText(/look the same as a post already here/)).toBeVisible();
});

test("a payment sheet adds clients, prices and payments", async ({ page, baseURL }, info) => {
  const fresh = `Copper Pot ${info.project.name}`;
  await signIn(page, "hr");
  await expect(heading(page, "Clients")).toBeVisible();
  const start = addDays(now, -6);
  const file = workbook({
    Payments: [
      ["Client Name", "Starting Date", "End Date", "Payment Recive Date", "Advance Payment", "Advance payment date"],
      ["NOVEMBER"],
      [fresh, { date: start }, { date: addDays(now, 24) }, { date: addDays(now, -1) }, { share: 0.5 }, { date: addDays(now, -7) }],
      [""],
    ],
  });
  await page.goto("/import");
  await expect(page.getByRole("button", { name: "Content sheet" })).toHaveCount(0);
  await page.getByLabel("Choose file").setInputFiles(file);
  const card = page.getByRole("region", { name: fresh });
  await expect(page.getByText("Headings skipped: NOVEMBER.")).toBeVisible();
  await expect(page.getByText("2 things left to settle")).toBeVisible();
  await expect(card.getByText("Enter the price first, because the advance is a percentage.")).toBeVisible();
  await card.getByLabel("Price a month").fill("30,000");
  await expect(card.getByLabel("Advance (50% of the price)")).toHaveValue("15000");
  await card.getByRole("button", { name: "Use the full balance, ₹15,000" }).click();
  await card.getByLabel("Reels").fill("4");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("payments.png"), ...shot });
  await page.getByRole("button", { name: "Import 1 month" }).click();
  await expect(page.getByRole("heading", { name: "1 month imported" })).toBeVisible();
  await expect(page.getByText("1 new client added.")).toBeVisible();

  await page.getByRole("link", { name: "See payments" }).click();
  await page.getByRole("combobox", { name: "Client" }).selectOption({ label: fresh });
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: fresh });
  await expect(row).toContainText("Paid");
  await expect(row).toContainText("₹30,000");
  await checkLayout(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export to Excel" }).click()]);
  expect(download.suggestedFilename()).toBe(`Payments ${now}.xlsx`);
  const saved = XLSX.read(readFileSync(await download.path()));
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(saved.Sheets.Payments);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ Client: fresh, Status: "Paid", Price: 30000, Received: 30000, Balance: 0 });

  // The rules hold for direct requests too.
  await login(page, baseURL!, "manager");
  const body = { clients: [{ id: null, name: "Sneaky", package: null, months: [{ start, end: addDays(now, 24), price: 1, payments: [] }] }] };
  expect((await page.request.post("/api/import/payments", { headers: { origin: baseURL! }, data: body })).status()).toBe(403);
  await login(page, baseURL!, "creator");
  await page.goto("/import");
  await expect(heading(page, "My tasks")).toBeVisible();
});

test("alerts arrive live, open the work, and count as read", async ({ page, browser, baseURL }, info) => {
  const headers = { origin: baseURL! };
  const topic = `Alert me ${info.project.name}`;
  await login(page, baseURL!, "owner");
  const made = await page.request.post("/api/clients", {
    headers,
    data: { profile: { name: `Topaz ${info.project.name}`, platforms: [], brandColors: [] }, package: { story: 1 }, billing: null, dates: { startDate: addDays(now, -5), endDate: addDays(now, 25) } },
  });
  const { id: clientId } = await made.json();
  await page.goto(`/clients/${clientId}`);
  await page.getByRole("button", { name: "New post" }).click();
  const creatorId = await page.getByRole("dialog").getByLabel("Assigned to").locator("option", { hasText: "Dev Nair" }).getAttribute("value");

  const context = await browser.newContext({ baseURL, viewport: page.viewportSize()!, isMobile: info.project.name === "phone", hasTouch: info.project.name === "phone" });
  const creator = await context.newPage();
  await login(creator, baseURL!, "creator");
  await creator.goto("/notifications");
  await expect(heading(creator, "Notifications")).toBeVisible();
  const clear = creator.getByRole("button", { name: "Mark all as read" });
  if (await clear.isVisible()) await clear.click();
  await expect(clear).toHaveCount(0);

  for (const words of [topic, `${topic} again`])
    expect((await page.request.post("/api/posts", { headers, data: { clientId, type: "post", date: addDays(now, 4), topic: words, assigneeId: creatorId } })).ok()).toBe(true);
  await expect(creator.getByRole("link", { name: /Notifications/ }).filter({ visible: true })).toContainText("2", { timeout: 5000 });
  await expect(creator.getByRole("main").getByText("2 new")).toBeVisible();
  await checkLayout(creator);
  await creator.screenshot({ path: info.outputPath("alerts.png"), animations: "disabled" });
  await creator.getByRole("link", { name: `New for you: ${topic} Topaz` }).click();
  await expect(heading(creator, topic)).toBeVisible();
  await creator.goto("/notifications");
  await expect(creator.getByRole("main").getByText("1 new")).toBeVisible();
  await context.close();
});
