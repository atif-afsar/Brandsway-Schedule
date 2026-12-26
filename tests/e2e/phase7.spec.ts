import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { addDays, dayName, today, weekday } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const now = today();
const shot = { animations: "disabled", fullPage: true } as const;
const login = (page: Page, origin: string, who: string) =>
  page.request.post("/api/auth/login", { headers: { origin }, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });
const serial = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000 + 25569;
type Value = string | number | boolean | { date: string } | { text: string; link: string } | { share: number };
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

test("a workbook with every client is imported with one button", async ({ page }, info) => {
  const [one, two] = [`Saffron House ${info.project.name}`, `Olive Gym ${info.project.name}`];
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const day = (offset: number) => ({ date: addDays(now, offset) });
  const heads = ["Day", "Date", "Content Type", "Post Content ", "Post/Reel", "Created by", "Update"];
  const design = "https://drive.google.com/file/d/demo/view";
  const file = workbook({
    Notes: [["Hello"]],
    [one]: [
      heads,
      ["", "", "", "Month Start", "", "", ""],
      ["Mon", day(-40), "Post", "Never posted", "", "", false],
      ["Mon", day(-5), "Crousel", "Opening offer", { text: "20 Dec", link: design }, "SOMEBODY", true],
      ["Tue", day(-4), "Hoilday", "", "", "", false],
      ["Wed", day(-3), "Reel", "Kitchen tour", "", "Dev", false],
      ["Fri", day(2), "Post", "", "", "", false],
    ],
    [two]: [heads, ["Mon", day(-1), "Reel", "Leg day", "", "", true]],
  });
  await page.goto("/import");
  await expect(heading(page, "Import Excel")).toBeVisible();
  await checkLayout(page);
  await page.getByLabel("Choose file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(page.getByText("Choose an Excel (.xlsx) or CSV file")).toBeVisible();
  await page.getByLabel("Choose file").setInputFiles(file);
  await expect(page.getByRole("heading", { name: "2 clients found in this file" })).toBeVisible();
  await expect(page.getByText("no posts to read: Notes")).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 post from finished months was never ticked" })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(one) }).click();
  await expect(page.getByText("Opening offer")).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("workbook.png"), ...shot });
  await page.getByRole("checkbox", { name: `Include ${two}` }).uncheck();
  await page.getByRole("checkbox", { name: `Include ${two}` }).check();
  await page.getByRole("button", { name: "Add 2 clients, 5 posts" }).click();
  await expect(page.getByRole("heading", { name: "2 clients ready" })).toBeVisible();
  await expect(page.getByText("5 posts added")).toBeVisible();
  await page.getByRole("link", { name: "See all clients" }).click();
  await expect(page.getByRole("link", { name: new RegExp(two) })).toBeVisible();
  await page.getByRole("link", { name: new RegExp(one) }).click();
  await expect(heading(page, one)).toBeVisible();
  // It opens like the tab in Excel: every day in order, with the same words, names, links and ticks.
  const cell = (label: string | RegExp) => page.getByLabel(label).filter({ visible: true });
  await expect(cell(/^Content for .*Carousel$/)).toHaveValue("Opening offer");
  await expect(cell("Posted: Opening offer")).toBeChecked();
  await expect(cell("Posted: Kitchen tour")).not.toBeChecked();
  await expect(cell("Created by, for Kitchen tour")).toHaveValue("Dev Nair");
  await expect(page.getByRole("link", { name: "Open link: Opening offer" }).filter({ visible: true })).toHaveAttribute("href", design);
  await expect(page.getByText("Holiday", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("sheet.png"), ...shot });

  // The same file again adds nothing.
  await page.goto("/import");
  await page.getByLabel("Choose file").setInputFiles(file);
  await expect(page.getByText("Already here: will match this file")).toHaveCount(2);
  await page.getByRole("button", { name: "Update 2 clients, 5 posts" }).click();
  await expect(page.getByRole("heading", { name: "Everything already matches your Excel" })).toBeVisible();

  // An edited file changes the same posts, and a deleted row goes away.
  const edited = workbook({ [one]: [heads, ["Mon", day(-40), "Post", "Never posted", "", "", false], ["Mon", day(-5), "Post", "Opening offer, 20% off", { text: "20 Dec", link: design }, "Atul", true], ["Wed", day(-3), "Reel", "Kitchen tour", "", "Dev", true], ["Fri", day(2), "", "", "", "", false]] });
  await page.goto("/import");
  await page.getByLabel("Choose file").setInputFiles(edited);
  await page.getByRole("button", { name: "Update 1 client, 3 posts" }).click();
  await expect(page.getByText("2 posts updated. 1 post removed, because it is not in your Excel")).toBeVisible();
  await page.goto("/clients");
  await page.getByRole("link", { name: new RegExp(one) }).click();
  await expect(cell(/^Content for .*Post$/)).toHaveValue("Opening offer, 20% off");
  await expect(cell("Posted: Kitchen tour")).toBeChecked();

  // Changes in the sheet are saved at once: a new post, its words, name and tick.
  const free = weekday(now) === 0 ? addDays(now, 1) : now;
  await cell(`Add a post on ${dayName(free)}`).selectOption("reel");
  await cell(`Content for ${dayName(free)}, Reel`).fill("Behind the counter");
  await page.keyboard.press("Enter");
  await cell("Created by, for Behind the counter").fill("Zaid");
  await page.keyboard.press("Enter");
  await cell("Posted: Behind the counter").check();
  await expect(page.getByText("Moved to Posted")).toBeVisible();
  await page.reload();
  await expect(cell("Posted: Behind the counter")).toBeChecked();
  await expect(cell("Created by, for Behind the counter")).toHaveValue("Zaid");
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
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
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

test("a payment tracker is saved with one button, and never twice", async ({ page, baseURL }, info) => {
  const known = `Juniper House ${info.project.name}`;
  const fresh = `Tin Kettle ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const made = await page.request.post("/api/clients", {
    headers: { origin: baseURL! },
    data: { profile: { name: known, platforms: [], brandColors: [] }, package: { post: 1 }, dates: { startDate: addDays(now, -3), endDate: addDays(now, 27) }, billing: { price: "", dueDate: addDays(now, -3), advance: "", advanceDate: now, advanceMethod: "upi" } },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const sheet = (received: number) => workbook({
    "Monthly Tracker": [
      ["Demo payment tracker"],
      ["Month", "Oct 2026"],
      ["Client", "Monthly Fee", "Due Date", "Status", "Received", "Balance", "Payment Mode", "Notes"],
      [known.replace("House ", "House and more "), 12000, { date: addDays(now, -5) }, "Partial", received, 0, "Cash", "Rest next week"],
      [fresh, 9000, { date: addDays(now, -2) }, "Paid", 9000, 0, "UPI", ""],
      [`Not Fixed ${info.project.name}`, "", { date: addDays(now, -2) }, "Not Fixed", "", "", "", ""],
    ],
    // Has a Date and a Type column, but is not a content calendar.
    "Payment Log": [["Date", "Client", "For Month", "Amount", "Type", "Mode", "Notes"]],
  });
  await page.goto("/import");
  await page.getByLabel("Choose file").setInputFiles(sheet(5000));
  await expect(page.getByRole("heading", { name: "3 clients found in this payment sheet" })).toBeVisible();
  // A different name is not guessed when the words differ, so it is chosen by hand.
  await page.getByRole("combobox", { name: /Juniper House/ }).selectOption({ label: known });
  await expect(page.getByText("No fee yet, so there is nothing to save.")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "₹14,000" })).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("tracker.png"), ...shot });
  await page.getByRole("button", { name: "Save 2 clients" }).click();
  await expect(page.getByRole("heading", { name: "2 clients saved" })).toBeVisible();
  await expect(page.getByText("₹14,000 received was recorded.")).toBeVisible();

  // The same sheet later in the month adds only the new money.
  await page.goto("/import");
  await page.getByLabel("Choose file").setInputFiles(sheet(12000));
  await page.getByRole("combobox", { name: /Juniper House/ }).selectOption({ label: known });
  await page.getByRole("button", { name: "Save 2 clients" }).click();
  await expect(page.getByText("₹7,000 received was recorded.")).toBeVisible();
  await page.getByRole("link", { name: "See payments" }).click();
  await page.getByRole("combobox", { name: "Client" }).selectOption({ label: known });
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: known });
  await expect(row).toContainText("Paid");
  await expect(row).toContainText("₹12,000");

  await login(page, baseURL!, "manager");
  const body = { later: false, rows: [{ id: null, name: "Sneaky", start: addDays(now, -2), end: addDays(now, 28), price: 1, before: 0, payment: null }] };
  expect((await page.request.post("/api/import/tracker", { headers: { origin: baseURL! }, data: body })).status()).toBe(403);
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
