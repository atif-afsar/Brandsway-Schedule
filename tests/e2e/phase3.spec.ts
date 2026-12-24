import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { addDays, dayName, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const shot = { animations: "disabled" } as const;
const picture = () => sharp({ create: { width: 900, height: 900, channels: 3, background: "#6b41c4" } }).png().toBuffer();
// Its month always covers today, whatever day the tests run on.
async function makeClient(page: Page, origin: string, name: string) {
  const day = today();
  const response = await page.request.post("/api/clients", {
    headers: { origin },
    data: {
      profile: { name, contactName: "", contactPhone: "", whatsappGroupName: "", platforms: ["instagram"], brandColors: [], driveFolderUrl: "" },
      package: { story: 1 },
      billing: null,
      dates: { startDate: addDays(day, -5), endDate: addDays(day, 25) },
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).id as string;
}
async function other(browser: Browser, baseURL: string, person: string, size: { width: number; height: number }) {
  const context = await browser.newContext({ baseURL, viewport: size });
  const page = await context.newPage();
  await page.request.post("/api/auth/login", { headers: { origin: baseURL }, data: { email: `${person}@example.com`, password: DEMO_PASSWORD } });
  return page;
}
async function creatorId(page: Page, clientId: string) {
  await page.goto(`/clients/${clientId}`);
  await page.getByRole("button", { name: "New post" }).click();
  const id = await page.getByRole("dialog").getByLabel("Assigned to").locator("option", { hasText: "Dev Nair" }).getAttribute("value");
  await page.keyboard.press("Escape");
  return id!;
}

test("a post goes from idea to posted, and everyone sees it live", async ({ page, browser, baseURL }, info) => {
  const topic = `Launch day ${info.project.name}`;
  await signIn(page, "manager");
  await expect(heading(page, "Content")).toBeVisible();
  const clientId = await makeClient(page, baseURL!, `Lantern Tea ${info.project.name}`);
  const creator = await other(browser, baseURL!, "creator", page.viewportSize()!);
  await creator.goto("/my-tasks");
  await expect(heading(creator, "My tasks")).toBeVisible();
  await expect(creator.getByRole("button", { name: "Start: Sample Clinic winter offer" })).toBeVisible();

  await page.goto(`/clients/${clientId}`);
  await checkLayout(page);
  await page.getByRole("button", { name: "New post" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Topic").fill(topic);
  await dialog.getByLabel("Publish date").fill(addDays(today(), 90));
  await dialog.getByLabel("Assigned to").selectOption({ label: "Dev Nair" });
  await dialog.getByRole("button", { name: "Add post" }).click();
  await expect(dialog.getByText("no month that covers that date")).toBeVisible();
  await dialog.getByLabel("Publish date").fill(today());
  await checkLayout(page);
  await dialog.getByRole("button", { name: "Add post" }).click();
  await expect(dialog).toHaveCount(0);

  // Nobody reloads the creator's page.
  const card = creator.getByRole("article").filter({ hasText: topic });
  await expect(card).toBeVisible({ timeout: 5000 });
  await checkLayout(creator);
  await card.getByRole("button", { name: `Start: ${topic}` }).click();
  await expect(card.getByText("In progress")).toBeVisible();

  await card.getByRole("button", { name: new RegExp(`${topic}$`) }).first().click();
  const sheet = creator.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Creative" })).toBeVisible();
  await expect(sheet.getByLabel("Type")).toHaveCount(0);
  await sheet.getByLabel("Add preview").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: await picture() });
  await expect(sheet.getByAltText("Preview, version 1")).toBeVisible();
  await sheet.getByLabel("Google Drive link").fill("drive.google.com/x");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.getByText("Paste the full link")).toBeVisible();
  await sheet.getByLabel("Google Drive link").fill("https://drive.google.com/file/d/demo");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.getByRole("link", { name: /Open link/ })).toBeVisible();
  await sheet.getByLabel("Caption").fill("We open the doors at nine.");
  await sheet.getByRole("button", { name: "Save caption" }).click();
  await expect(sheet.getByText("Caption changed")).toBeVisible();
  await checkLayout(creator);
  await creator.screenshot({ path: info.outputPath("creator-sheet.png"), ...shot });
  await sheet.getByRole("button", { name: "Ready" }).click();
  await expect(sheet.getByText("Internal review").first()).toBeVisible();
  await creator.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(creator.getByRole("region", { name: "Waiting for review" })).toContainText(topic);

  // The table: ask for changes needs a comment.
  await page.goto(`/clients/${clientId}?view=table`);
  await page.getByRole("button", { name: "Status: Internal review. Change" }).filter({ visible: true }).click();
  await page.getByRole("menuitem", { name: "Changes needed" }).click();
  await dialog.getByRole("button", { name: "Ask for changes" }).click();
  await expect(dialog.getByText("Say what needs to change.")).toBeVisible();
  await dialog.getByLabel("Your note").fill("Please use the new logo.");
  await dialog.getByRole("button", { name: "Ask for changes" }).click();
  const changes = creator.getByRole("region", { name: "Changes needed" });
  await expect(changes).toContainText(topic, { timeout: 5000 });
  await changes.getByRole("button", { name: `Start changes: ${topic}` }).click();
  await creator.getByRole("button", { name: `Ready: ${topic}` }).click();

  // The table and board: one tap for each step.
  const step = (name: string) => page.getByRole("button", { name: `${name}: ${topic}` }).filter({ visible: true });
  await step("Send to client").click();
  await page.getByRole("button", { name: /Mark as sent/ }).click();
  await expect(step("Approved")).toBeVisible();
  await page.goto(`/clients/${clientId}?view=board`);
  await checkLayout(page);
  await step("Approved").click();
  await expect(step("Mark as posted")).toBeVisible();

  // Editing an approved caption asks first, then goes back for a check.
  await page.getByRole("article").filter({ hasText: topic }).getByRole("button").first().click();
  await expect(page.getByLabel("Caption")).toHaveValue("We open the doors at nine.");
  await page.getByLabel("Caption").fill("We open the doors at ten.");
  await page.getByRole("button", { name: "Save caption" }).click();
  await expect(page.getByText("This post is approved.")).toBeVisible();
  await page.getByRole("button", { name: "Leave it as it is" }).click();
  await expect(page.getByRole("button", { name: "Status: Approved. Change" })).toBeVisible();
  await page.getByRole("button", { name: "Save caption" }).click();
  await page.getByRole("button", { name: "Change it" }).click();
  await expect(page.getByRole("button", { name: "Status: Internal review. Change" })).toBeVisible();
  await expect(page.getByText("Sent back for a check because the post was edited")).toBeVisible();
  await expect(page.getByText("Meera Joshi: Approved → Internal review")).toBeVisible();
  await expect(page.getByText("Please use the new logo.").first()).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("manager-sheet.png"), ...shot });

  // Someone else saves the caption while the creator is writing.
  await creator.getByRole("region", { name: "Waiting for review" }).getByRole("article").filter({ hasText: topic }).getByRole("button").first().click();
  await expect(sheet.getByLabel("Caption")).toHaveValue("We open the doors at ten.");
  await sheet.getByLabel("Caption").fill("My own words");
  await page.getByLabel("Caption").fill("We open the doors at eleven.");
  await page.getByRole("button", { name: "Save caption" }).click();
  await expect(sheet.getByText("Someone else changed this caption")).toBeVisible({ timeout: 5000 });
  await expect(sheet.getByLabel("Caption")).toHaveValue("My own words");
  await sheet.getByRole("button", { name: "Use theirs" }).click();
  await expect(sheet.getByLabel("Caption")).toHaveValue("We open the doors at eleven.");
  await creator.context().close();

  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Send to client" }).click();
  await page.getByRole("button", { name: /Mark as sent/ }).click();
  await panel.getByRole("button", { name: "Approved", exact: true }).click();
  await panel.getByRole("button", { name: "Mark as posted" }).click();
  await page.getByLabel("Link to the live post").fill("https://www.instagram.com/p/demo");
  await page.getByRole("dialog", { name: "Mark as posted" }).getByRole("button", { name: "Mark as posted" }).click();
  await expect(panel.getByRole("link", { name: /Open live post/ })).toHaveAttribute("href", "https://www.instagram.com/p/demo");
  await page.getByRole("link", { name: "Open as a full page" }).click();
  await expect(heading(page, topic)).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("post-page.png"), fullPage: true, ...shot });
});

test("content page: inline edits, filters, bulk changes, calendar and late work", async ({ page, baseURL }, info) => {
  const phone = info.project.name === "phone";
  const client = `Pine Studio ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const clientId = await makeClient(page, baseURL!, client);
  const assigneeId = await creatorId(page, clientId);
  const add = async (topic: string, date: string) => {
    const response = await page.request.post("/api/posts", { headers: { origin: baseURL! }, data: { clientId, type: "reel", date, topic, assigneeId } });
    expect(response.ok(), await response.text()).toBe(true);
  };
  const yesterday = addDays(today(), -1);
  await add("Late one", yesterday);
  await add("Today one", today());
  await add("Today two", today());

  await page.goto(`/content?client=${clientId}&month=${today().slice(0, 7)}`);
  await expect(page.getByText("Today one").or(page.locator('input[value="Today one"]')).filter({ visible: true }).first()).toBeVisible();
  await checkLayout(page);
  await page.getByRole("button", { name: "Late only (1)" }).click();
  await expect(page.getByText("1 day late").filter({ visible: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Late only (1)" }).click();

  if (phone) await page.getByRole("button", { name: "Select", exact: true }).click();
  for (const topic of ["Today one", "Today two"]) await page.getByRole("checkbox", { name: `Select ${topic}` }).filter({ visible: true }).check();
  const bar = page.getByRole("region", { name: "Selected posts" });
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("bulk.png"), ...shot });
  await bar.getByRole("button", { name: "Status" }).click();
  await page.getByRole("menuitem", { name: "Internal review" }).click();
  await expect(page.getByText("2 posts updated")).toBeVisible();
  await expect(page.getByRole("button", { name: "Status: Internal review. Change" }).filter({ visible: true })).toHaveCount(2);
  await expect(bar).toHaveCount(0);

  if (!phone) {
    const row = page.getByRole("row").filter({ has: page.locator('input[value="Today two"]') });
    await row.getByLabel(/^Topic for/).fill("Renamed here");
    await row.getByLabel(/^Topic for/).press("Enter");
    const renamed = page.getByRole("row").filter({ has: page.locator('input[value="Renamed here"]') });
    // Straight after another edit, so it must not count as someone else's change.
    await renamed.getByLabel(/^Assigned to/).selectOption({ label: "Zoya Mirza" });
    await expect(page.locator("[data-sonner-toast][data-type=error]")).toHaveCount(0);
    await page.reload();
    await expect(renamed.getByLabel(/^Assigned to/).locator("option:checked")).toHaveText("Zoya Mirza");
  }

  await page.getByRole("button", { name: "Calendar" }).click();
  await checkLayout(page);
  if (phone) {
    await page.getByRole("button", { name: `${dayName(today())}, 2 posts` }).click();
    await expect(page.getByRole("article")).toHaveCount(2);
  } else if (yesterday.slice(0, 7) === today().slice(0, 7)) {
    // Drag the late post onto today.
    const chip = page.locator(`button[title*="Late one"]`);
    const target = page.getByRole("heading", { name: dayName(today()), exact: true }).locator("..");
    const [a, b] = [(await chip.boundingBox())!, (await target.boundingBox())!];
    await page.mouse.move(a.x + 20, a.y + 10);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(target.locator(`button[title*="Late one"]`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Late only (0)" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.screenshot({ path: info.outputPath("calendar.png"), fullPage: true, ...shot });

  if (!phone) {
    await page.getByRole("button", { name: "Board" }).click();
    const column = (name: string) => page.getByRole("region", { name: "Board" }).getByRole("heading", { name: new RegExp(`^${name}`) }).locator("..");
    const card = column("Idea").getByRole("article").filter({ hasText: "Late one" });
    const [a, b] = [(await card.boundingBox())!, (await column("In progress").boundingBox())!];
    await page.mouse.move(a.x + 40, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + 60, { steps: 8 });
    await page.mouse.up();
    await expect(column("In progress")).toContainText("Late one");
    await expect(page.getByText("Moved to In progress")).toBeVisible();
  }
});

test("posts are protected from people without access", async ({ page, baseURL }) => {
  const origin = { origin: baseURL! };
  const login = (who: string) => page.request.post("/api/auth/login", { headers: origin, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });
  await login("creator2");
  await page.goto("/my-tasks");
  await page.getByRole("article").filter({ hasText: "Example Bakery winter offer" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/post=/);
  const id = new URL(page.url()).searchParams.get("post")!;
  expect((await page.request.get(`/api/posts/${id}`)).status()).toBe(200);
  const patch = { change: { topic: "Mine now" }, seen: "2026-01-01" };
  expect((await page.request.patch(`/api/posts/${id}`, { headers: origin, data: patch })).ok()).toBe(false);
  for (const who of ["creator", "hr"]) {
    await login(who);
    expect((await page.request.get(`/api/posts/${id}`)).status()).toBe(404);
    expect((await page.request.post(`/api/posts/${id}/status`, { headers: origin, data: { from: "idea", to: "in_progress" } })).ok()).toBe(false);
    expect((await page.goto(`/posts/${id}`))!.status()).toBe(404);
  }
  await page.context().clearCookies();
  expect((await page.request.get("/api/live")).status()).toBe(401);
});
