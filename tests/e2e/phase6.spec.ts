import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { addDays, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const shot = { animations: "disabled", fullPage: true } as const;
const now = today();
const picture = () => sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#16734a" } }).png().toBuffer();

async function setUp(page: Page, origin: string, name: string, topics: string[]) {
  const headers = { origin };
  const client = await page.request.post("/api/clients", {
    headers,
    data: {
      profile: { name, platforms: ["instagram"], brandColors: [], whatsappGroupName: `${name} group` },
      package: { story: 1 },
      billing: { price: "43210", dueDate: now, advance: "", advanceDate: now, advanceMethod: "upi" },
      dates: { startDate: addDays(now, -5), endDate: addDays(now, 25) },
    },
  });
  expect(client.ok(), await client.text()).toBe(true);
  const { id: clientId } = await client.json();
  const posts: string[] = [];
  for (const [index, topic] of topics.entries()) {
    const made = await page.request.post("/api/posts", { headers, data: { clientId, type: index ? "reel" : "post", date: addDays(now, 5 + index), topic, assigneeId: null } });
    const { id } = (await made.json()) as { id: string };
    posts.push(id);
    await page.request.post(`/api/posts/${id}/preview`, { headers: { ...headers, "content-type": "application/octet-stream" }, data: await picture() });
    await page.request.post(`/api/posts/${id}/comments`, { headers, data: { body: "Internal: do not show the client" } });
    const moved = await page.request.post(`/api/posts/${id}/status`, { headers, data: { from: "idea", to: "internal_review" } });
    expect(moved.ok(), await moved.text()).toBe(true);
  }
  return { clientId, posts };
}

test("a client approves and asks for changes from a phone, without a login", async ({ page, browser, baseURL }, info) => {
  await page.context().route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>WhatsApp</title>" }));
  const name = `Juniper Cafe ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const { clientId, posts } = await setUp(page, baseURL!, name, ["Winter menu", "Barista at work", "Weekend brunch"]);
  await page.goto(`/clients/${clientId}?view=table`);
  await expect(page.getByRole("button", { name: "Send to client: Winter menu" }).filter({ visible: true })).toBeVisible();

  // Pick all three and send them in one message.
  const select = page.getByRole("button", { name: "Select", exact: true });
  if (await select.isVisible()) await select.click();
  for (const topic of ["Winter menu", "Barista at work", "Weekend brunch"]) await page.getByRole("checkbox", { name: new RegExp(topic) }).filter({ visible: true }).check();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("bar.png"), animations: "disabled" });
  await page.getByRole("button", { name: `Send to ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`choose the group “${name} group”`)).toBeVisible();
  const box = dialog.getByLabel("Message");
  await expect(box).toHaveValue(new RegExp(`Hello ${name} team,\\n3 posts are ready for your approval:\\n${baseURL}/a/`));
  const url = (await box.inputValue()).match(/http\S+\/a\/\S+/)![0];
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("send.png"), animations: "disabled" });
  await box.fill("No link here");
  await expect(dialog.getByRole("link", { name: "Open WhatsApp" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Put the message back" }).click();
  await box.fill(`Good morning!\n${url}`);
  const [whatsapp] = await Promise.all([page.context().waitForEvent("page"), dialog.getByRole("link", { name: "Open WhatsApp" }).click()]);
  expect(new URL(whatsapp.url()).searchParams.get("text")).toBe(`Good morning!\n${url}`);
  await whatsapp.close();
  await expect(dialog.getByRole("heading", { name: "Did you send it?" })).toBeVisible();
  await checkLayout(page);

  // WhatsApp and curious people open links. That must never answer for the client.
  const visitor = await browser.newContext({ baseURL, viewport: page.viewportSize()!, isMobile: info.project.name === "phone", hasTouch: info.project.name === "phone" });
  for (let visit = 0; visit < 3; visit++) expect((await visitor.request.get(url)).ok()).toBe(true);
  await dialog.getByRole("button", { name: "Yes, sent" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approved: Winter menu" }).filter({ visible: true })).toBeVisible();

  const client = await visitor.newPage();
  await client.goto(url);
  await expect(heading(client, "3 posts for your approval")).toBeVisible();
  const card = (topic: string) => client.getByRole("article", { name: topic });
  const image = card("Winter menu").getByRole("img");
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(100);
  await checkLayout(client);
  await client.screenshot({ path: info.outputPath("approval.png"), ...shot });
  expect(await client.content()).not.toMatch(/₹|43,?210|Internal: do not show|Sample Clinic|Kabir|Meera/);

  await card("Winter menu").getByRole("button", { name: "Approve" }).click();
  const ask = client.getByRole("dialog");
  await ask.getByRole("button", { name: "Approve" }).click();
  await expect(ask.getByText("Enter your name")).toBeVisible();
  await ask.getByLabel("Your name").fill("Rohan Mehta");
  await checkLayout(client);
  await ask.getByRole("button", { name: "Approve" }).click();
  await expect(card("Winter menu").getByText("Approved by Rohan Mehta")).toBeVisible();
  // The office sees it without a refresh.
  await expect(page.getByRole("button", { name: "Mark as posted: Winter menu" }).filter({ visible: true })).toBeVisible({ timeout: 5000 });

  await card("Barista at work").getByRole("button", { name: "Request changes" }).click();
  await expect(ask.getByLabel("Your name")).toHaveCount(0);
  await ask.getByRole("button", { name: "Send changes" }).click();
  await expect(ask.getByText("Say what needs to change")).toBeVisible();
  await ask.getByLabel("Your changes").fill("Please show the new cups.");
  await client.screenshot({ path: info.outputPath("changes.png"), animations: "disabled" });
  await ask.getByRole("button", { name: "Send changes" }).click();
  await expect(card("Barista at work").getByText("Rohan Mehta asked for changes")).toBeVisible();

  // The team edits the third post while the client is looking at it.
  const edited = await page.request.patch(`/api/posts/${posts[2]}`, {
    headers: { origin: baseURL! },
    data: { change: { caption: "New words" }, seen: (await (await page.request.get(`/api/posts/${posts[2]}`)).json()).post.seen, confirm: true },
  });
  expect(edited.ok(), await edited.text()).toBe(true);
  await card("Weekend brunch").getByRole("button", { name: "Approve" }).click();
  await expect(client.getByText("A newer version is coming", { exact: true })).toBeVisible();
  await expect(heading(client, "Nothing left to approve")).toBeVisible();
  await checkLayout(client);
  await client.screenshot({ path: info.outputPath("answered.png"), ...shot });

  // The comment reaches the post, and the link can be turned off there.
  await page.goto(`/posts/${posts[1]}`);
  await expect(page.getByText("Please show the new cups.").first()).toBeVisible();
  await expect(page.getByText("(client)").first()).toBeVisible();
  await checkLayout(page);
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText(/Turned off/).first()).toBeVisible();
  await client.reload();
  await expect(heading(client, "This link was turned off")).toBeVisible();
  await checkLayout(client);
  expect((await visitor.request.get(`${url}/preview/${posts[0]}`)).status()).toBe(404);
  await client.goto("/a/not-a-real-link");
  await expect(heading(client, "This link doesn’t work")).toBeVisible();
  await visitor.close();
});

test("approve all, and closing without sending switches the link off", async ({ page, browser, baseURL }, info) => {
  const headers = { origin: baseURL! };
  await page.request.post("/api/auth/login", { headers, data: { email: "manager@example.com", password: DEMO_PASSWORD } });
  await page.request.post("/api/auth/login", { headers, data: { email: "owner@example.com", password: DEMO_PASSWORD } });
  const { clientId, posts } = await setUp(page, baseURL!, `Marigold Gym ${info.project.name}`, ["Leg day", "New timings"]);
  await page.goto(`/clients/${clientId}?view=table`);
  await page.getByRole("button", { name: "Send to client: Leg day" }).filter({ visible: true }).click();
  const box = page.getByRole("dialog").getByLabel("Message");
  await expect(box).toHaveValue(/1 post is ready/);
  const unused = (await box.inputValue()).match(/http\S+\/a\/\S+/)![0];
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  const client = await (await browser.newContext({ baseURL, viewport: page.viewportSize()! })).newPage();
  await expect(async () => {
    await client.goto(unused);
    await expect(heading(client, "This link was turned off")).toBeVisible({ timeout: 500 });
  }).toPass();

  const link = await (await page.request.post("/api/approvals", { headers, data: { posts } })).json();
  await client.goto(link.url);
  await client.getByRole("button", { name: "Approve all 2" }).click();
  await client.getByLabel("Your name").fill("Asha");
  await client.getByRole("dialog").getByRole("button", { name: "Approve all 2" }).click();
  await expect(client.getByText("Approved by Asha")).toHaveCount(2);

  // Creators cannot make links, and another website cannot answer for a client.
  await page.request.post("/api/auth/login", { headers, data: { email: "creator@example.com", password: DEMO_PASSWORD } });
  expect((await page.request.post("/api/approvals", { headers, data: { posts } })).status()).toBe(403);
  const forged = await client.request.post("/api/approve", { headers: { origin: "https://example.org" }, data: { token: "x", posts, decision: "approved", name: "x" } });
  expect(forged.status()).toBe(403);
  await client.context().close();
});
