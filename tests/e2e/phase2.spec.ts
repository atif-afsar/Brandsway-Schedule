import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { cycleEnd } from "../../src/lib/cycles";
import { addDays, longDay, shortDay, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const shot = { animations: "disabled" } as const;
const picture = () => sharp({ create: { width: 600, height: 400, channels: 3, background: "#1d5fc4" } }).png().toBuffer();

test("owner adds a client with a logo, package, dates and price", async ({ page }, info) => {
  const name = `Harbour Gym ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  await page.goto("/clients");
  await expect(heading(page, "Clients")).toBeVisible();
  await checkLayout(page);
  await page.getByRole("link", { name: "Add client" }).click();

  await expect(heading(page, "Add client")).toBeVisible();
  const add = page.getByRole("button", { name: "Add client" });
  await add.click();
  await expect(page.getByText("Enter the client's name")).toBeVisible();
  await page.getByLabel("Client name").fill(name);
  await expect(page.getByText("Enter the client's name")).toHaveCount(0);
  await expect(page.getByText("13 posts every month")).toBeVisible();
  await page.getByRole("button", { name: "One more: Stories" }).click();
  await page.getByRole("button", { name: "One fewer: Stories" }).click();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("new.png"), fullPage: true, ...shot });

  await page.getByRole("button", { name: /More details/ }).click();
  await page.getByLabel("Add logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await picture() });
  await page.getByLabel("Contact person").fill("Demo Person");
  await page.getByText("Facebook", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Facebook" })).toBeChecked();
  await page.getByLabel("First day").fill("2030-11-12");
  await expect(page.getByLabel("Renewal date")).toHaveValue("2030-12-12");
  await page.getByLabel("First day").fill(today());
  await expect(page.getByLabel("Renewal date")).toHaveValue(cycleEnd(today()));
  await page.getByLabel("Advance received").fill("10,000");
  await add.click();
  await expect(page.getByText("Enter the price first")).toBeVisible();
  await page.getByLabel("Price a month").fill("twenty");
  await add.click();
  await expect(page.getByText("Enter an amount, like 20,000")).toBeVisible();
  await page.getByLabel("Price a month").fill("1,20,000");
  // A mistake in the folded part opens it, so it can be seen.
  await page.getByLabel("Phone").fill("12");
  await page.getByRole("button", { name: /More details/ }).click();
  await add.click();
  await expect(page.getByText("Enter a valid phone number")).toBeVisible();
  await page.getByLabel("Phone").fill("");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("new-more.png"), fullPage: true, ...shot });
  await add.click();

  await expect(heading(page, name)).toBeVisible();
  await expect(page.getByText("0 of 8 posted")).toBeVisible();
  const last = longDay(addDays(cycleEnd(today()), -1));
  await expect(page.getByRole("heading", { level: 2, name: `${shortDay(today())} to ${last}` })).toBeVisible();
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("button", { name: "Status: Not started. Change" }).filter({ visible: true })).toHaveCount(13);
  await page.getByRole("button", { name: "Calendar" }).click();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("client.png"), fullPage: true, ...shot });
  const logo = page.locator("header img");
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320);

  await page.getByRole("link", { name: "Details" }).click();
  await expect(page.getByText("₹1,20,000")).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("details.png"), fullPage: true, ...shot });

  await page.getByRole("button", { name: "Edit profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Google Drive folder").fill("drive.google.com/abc");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByText("Paste the full link")).toBeVisible();
  await dialog.getByLabel("Google Drive folder").fill("https://drive.google.com/drive/folders/demo");
  await dialog.getByRole("button", { name: "Add colour" }).click();
  await page.screenshot({ path: info.outputPath("edit.png"), ...shot });
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("link", { name: "Open folder" })).toBeVisible();

  await page.getByRole("button", { name: "Edit package" }).click();
  await dialog.getByRole("button", { name: "One more: Reels" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("5 reels")).toBeVisible();

  await page.getByRole("button", { name: "Edit price" }).click();
  await dialog.getByLabel("Price a month").fill("125000");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("₹1,25,000")).toBeVisible();

  await page.getByRole("link", { name: "Activity" }).click();
  await expect(page.getByText("Reels: 4 → 5")).toBeVisible();
  await expect(page.getByText("Price: ₹1,20,000 → ₹1,25,000")).toBeVisible();
  await expect(page.getByText("₹10,000 by UPI")).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("activity.png"), fullPage: true, ...shot });

  await page.goto("/clients");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("₹1,25,000");
  await page.screenshot({ path: info.outputPath("clients.png"), fullPage: true, ...shot });
});

test("a social manager adds a client without ever seeing a price", async ({ page }, info) => {
  const name = `Quiet Books ${info.project.name}`;
  await signIn(page, "manager");
  await expect(heading(page, "Content")).toBeVisible();
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill("sample clinic");
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByText("You already have a client with this name.")).toBeVisible();
  await page.getByLabel("Client name").fill(name);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(heading(page, name)).toBeVisible();
  await page.getByRole("link", { name: "Details" }).click();
  await expect(page.getByRole("heading", { name: "Package" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Price" })).toHaveCount(0);
  await page.goto("/clients");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  // Checks everything the server sent, not only what is on screen.
  expect(await page.content()).not.toMatch(/₹|price/i);

  await page.context().clearCookies();
  await signIn(page, "hr");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("Price not set");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByText("but not the posts themselves")).toBeVisible();
});

test("client addresses are protected", async ({ page, baseURL }) => {
  const origin = { origin: baseURL! };
  const login = (who: string) =>
    page.request.post("/api/auth/login", { headers: origin, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });
  await login("owner");
  await page.goto("/clients");
  const href = (await page.getByRole("link", { name: /Example Bakery/ }).getAttribute("href"))!;
  const id = href.split("/").pop()!;
  const upload = (data: Buffer) => page.request.post(`/api/clients/${id}/logo`, { headers: origin, data });
  expect((await upload(Buffer.from("<svg onload=alert(1)>"))).status()).toBe(400);
  expect((await upload(Buffer.alloc(5 * 1024 * 1024 + 1))).status()).toBe(400);
  expect((await upload(await picture())).status()).toBe(200);
  expect((await page.request.get(`/api/clients/${id}/logo`)).headers()["content-type"]).toBe("image/webp");

  await login("manager");
  const price = { price: "1", dueDate: today() };
  expect((await page.request.post(`/api/clients/${id}/price`, { headers: origin, data: price })).status()).toBe(403);

  // This creator has no posts for Example Bakery.
  await login("creator");
  expect((await page.request.get(`/api/clients/${id}/logo`)).status()).toBe(404);
  expect((await page.request.post(`/api/clients/${id}/package`, { headers: origin, data: { post: 1 } })).status()).toBe(403);
  await page.goto(href);
  await expect(heading(page, "My tasks")).toBeVisible();
  await page.context().clearCookies();
  expect((await page.request.get(`/api/clients/${id}/logo`)).status()).toBe(404);
});

test("a whole month is filled from a pasted list", async ({ page }, info) => {
  const name = `Lime Studio ${info.project.name}`;
  await signIn(page, "manager");
  await expect(heading(page, "Content")).toBeVisible();
  // From nothing to a planned month: one name, one list.
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(name);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(heading(page, name)).toBeVisible();
  await page.getByRole("button", { name: "Add topics (13)" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save topics" }).click();
  await expect(dialog.getByText("Write at least one topic.")).toBeVisible();
  await dialog.getByLabel(/^Topic for/).first().evaluate((input) => {
    const data = new DataTransfer();
    data.setData("text", "New menu\r\n\r\nMeet the chef\r\nWeekend offer\r\n");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(dialog.getByLabel(/^Topic for/).nth(2)).toHaveValue("Weekend offer");
  await dialog.getByLabel("Who will make these?").selectOption({ label: "Dev Nair" });
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("topics.png"), ...shot });
  await dialog.getByRole("button", { name: "Save 3 topics" }).click();
  await expect(page.getByText("3 topics saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add topics (10)" })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, "creator");
  await expect(heading(page, "My tasks")).toBeVisible();
  await expect(page.getByText("Meet the chef").first()).toBeVisible();
});
