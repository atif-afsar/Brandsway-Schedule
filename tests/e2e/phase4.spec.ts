import { expect, test, type Page } from "@playwright/test";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { cycleEnd } from "../../src/lib/cycles";
import { addDays, longDay, shortDay, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

const shot = { animations: "disabled" } as const;
const now = today();
const login = (page: Page, origin: string, who: string) =>
  page.request.post("/api/auth/login", { headers: { origin }, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });

/** A client whose month ends in four days, priced at ₹20,000 and not due until tomorrow. */
async function makeClient(page: Page, origin: string, name: string, price = "20000") {
  const start = addDays(now, -26);
  const response = await page.request.post("/api/clients", {
    headers: { origin },
    data: {
      profile: { name, platforms: ["instagram"], brandColors: [] },
      package: { post: 4, reel: 2 },
      dates: { startDate: start, endDate: addDays(now, 4) },
      billing: { price, dueDate: addDays(now, 1), advance: "", advanceDate: now, advanceMethod: "upi" },
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).id as string;
}

test("HR records payments, and the owner corrects and voids them", async ({ page, baseURL }, info) => {
  const name = `Cedar Cafe ${info.project.name}`;
  await signIn(page, "hr");
  await expect(heading(page, "Clients")).toBeVisible();
  const id = await makeClient(page, baseURL!, name);
  await page.goto("/payments");
  await expect(heading(page, "Payments")).toBeVisible();
  await checkLayout(page);
  await page.getByRole("combobox", { name: "Client" }).selectOption({ label: name });
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Due");
  await expect(row).toContainText("₹20,000 due");
  await row.getByRole("button", { name: /Add payment/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount received")).toHaveValue("20000");
  await dialog.getByRole("radio", { name: /Other amount/ }).check();
  await expect(dialog.getByLabel("Amount received")).toHaveValue("");
  await expect(dialog.getByLabel("Amount received")).toBeFocused();
  await dialog.getByRole("radio", { name: /Full amount/ }).check();
  await expect(dialog.getByLabel("Amount received")).toHaveValue("20000");
  await dialog.getByRole("radio", { name: /20%/ }).check();
  await expect(dialog.getByLabel("Amount received")).toHaveValue("4000");
  await dialog.getByLabel("Amount received").fill("0");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog.getByText("Enter an amount above zero")).toBeVisible();
  await dialog.getByLabel("Amount received").fill("10,000");
  await expect(dialog.getByRole("radio", { name: /50%/ })).toBeChecked();
  await expect(dialog.getByText("₹10,000 will still be due")).toBeVisible();
  await dialog.getByText("Add a reference or note").click();
  await dialog.getByLabel("Reference").fill("UPI-DEMO-1");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("add.png"), ...shot });
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(row).toContainText("Part paid");
  await expect(row).toContainText("₹10,000 due");
  await expect(row).toContainText("₹10,000 of ₹20,000 received");
  await row.getByRole("button", { name: "1 payment" }).click();
  await expect(row.getByRole("list")).toContainText("UPI on");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("payments.png"), fullPage: true, ...shot });

  // A due date in the past turns the same balance overdue. A discount can clear it.
  await row.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByText("Recorded by Ritu Sethi")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Options for/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Renewal" })).toContainText("Waiting for the owner to renew");
  const change = async (label: string, value: string) => {
    await page.getByRole("button", { name: "Price or discount" }).click();
    await dialog.getByLabel(label).fill(value);
    await dialog.getByRole("button", { name: "Save" }).click();
  };
  await change("Rest due by", addDays(now, -1));
  await expect(page.getByText("Overdue")).toBeVisible();
  await expect(page.getByText("Part paid")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "₹10,000 due" })).toBeVisible();
  await change("Discount", "30000");
  await expect(dialog.getByText("The discount can't be more than the price")).toBeVisible();
  await dialog.getByLabel("Discount").fill("10000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Nothing is due.")).toBeVisible();
  await expect(page.getByText("₹20,000 less ₹10,000 discount")).toBeVisible();

  await login(page, baseURL!, "owner");
  await page.goto(`/clients/${id}?tab=payments`);
  await page.getByRole("button", { name: /^Options for ₹10,000/ }).click();
  await page.getByRole("menuitem", { name: "Correct payment" }).click();
  await dialog.getByLabel("Amount received").fill("9000");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("₹1,000", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Options for ₹9,000/ }).click();
  await page.getByRole("menuitem", { name: "Void payment" }).click();
  await dialog.getByRole("button", { name: "Void payment" }).click();
  await expect(dialog.getByText("Say why")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Entered twice");
  await dialog.getByRole("button", { name: "Void payment" }).click();
  await expect(page.getByText(/Voided by Kabir Rao.*Entered twice/)).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "₹10,000 due" })).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("tab.png"), fullPage: true, ...shot });
  await page.getByRole("link", { name: "Activity" }).click();
  await expect(page.getByText("voided a payment of ₹9,000")).toBeVisible();
  await expect(page.getByText("Amount: ₹10,000 → ₹9,000")).toBeVisible();
});

test("the owner renews, changes the renewal, then pauses instead", async ({ page, baseURL }, info) => {
  const name = `Willow Spa ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const id = await makeClient(page, baseURL!, name);
  const start = addDays(now, 4);
  await page.goto(`/clients/${id}`);
  const banner = page.getByRole("region", { name: "Renewal" });
  await expect(banner).toContainText("This month ends in 4 days");
  await checkLayout(page);
  await banner.getByRole("button", { name: "Renew" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("First day")).toHaveValue(start);
  await expect(dialog.getByLabel("Price a month")).toHaveValue("20000");
  await dialog.getByLabel("First day").fill(addDays(start, -2));
  await dialog.getByRole("button", { name: "Renew" }).click();
  await expect(dialog.getByText("Those dates overlap the month before")).toBeVisible();
  await dialog.getByLabel("First day").fill(start);
  await dialog.getByLabel("Price a month").fill("25,000");
  await dialog.getByRole("button", { name: "One more: Stories" }).click();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("renew.png"), ...shot });
  await dialog.getByRole("button", { name: "Renew" }).click();
  await expect(banner).toContainText("Renewed");
  const range = (end: string) => `${shortDay(start)} to ${longDay(addDays(end, -1))}`;
  await expect(banner).toContainText(/The next month runs/);
  await page.screenshot({ path: info.outputPath("renewed.png"), fullPage: true, ...shot });

  await page.goto(`/clients/${id}?tab=payments`);
  await expect(page.getByRole("region", { name: new RegExp(`^${shortDay(start)} to`) })).toContainText("₹25,000");
  await banner.getByRole("button", { name: "Edit renewal" }).click();
  const end = addDays(cycleEnd(start), 1);
  await dialog.getByLabel("Renewal date").fill(end);
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(banner).toContainText(range(end));

  // Work has started on the next month, so pausing asks first.
  const added = await page.request.post("/api/posts", {
    headers: { origin: baseURL! },
    data: { clientId: id, type: "post", date: start, topic: "Early idea", assigneeId: null },
  });
  expect(added.ok()).toBe(true);
  await banner.getByRole("button", { name: "Pause or stop" }).click();
  await page.getByRole("menuitem", { name: "Pause after this month" }).click();
  await dialog.getByRole("button", { name: "Pause client" }).click();
  await expect(dialog.getByText("Work has already started on the next month")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel those posts and continue" }).click();
  await expect(banner).toContainText("Pauses after this month");
  await expect(page.getByRole("region", { name: new RegExp(`^${shortDay(start)} to`) })).toHaveCount(0);
  await expect(banner.getByRole("button", { name: "Renew instead" })).toBeVisible();
  await page.goto("/clients");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("Pauses in 4 days");
});

test("a price and a part paid in advance are saved together", async ({ page, baseURL }, info) => {
  const name = `Opal Prints ${info.project.name}`;
  await login(page, baseURL!, "owner");
  await makeClient(page, baseURL!, name, "");
  await page.goto("/payments");
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: /Set price/ }).click();
  const dialog = page.getByRole("dialog");
  // Choosing a part before the price asks for the price, and saves nothing.
  await dialog.getByRole("radio", { name: /50% advance/ }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter the price first")).toBeVisible();
  await dialog.getByLabel("Price (₹)").fill("30,000");
  await dialog.getByLabel("Discount").fill("5000");
  await expect(dialog.getByRole("radio", { name: /50% advance/ })).toBeChecked();
  await expect(dialog.getByText("₹12,500 still due")).toBeVisible();
  await dialog.getByRole("radio", { name: /20% advance/ }).check();
  await expect(dialog.getByText("₹20,000 still due")).toBeVisible();
  await dialog.getByRole("radio", { name: /Other amount/ }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter an amount, like 5,000")).toBeVisible();
  await dialog.getByRole("radio", { name: /50% advance/ }).check();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("price.png"), ...shot });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("Part paid");
  await expect(row).toContainText("₹12,500 of ₹25,000 received");
  await row.getByRole("button", { name: "1 payment" }).click();
  await expect(row.getByRole("list")).toContainText("₹12,500");
});

test("money stays hidden and month-end choices stay with the owner", async ({ page, baseURL }, info) => {
  const origin = { origin: baseURL! };
  await login(page, baseURL!, "owner");
  const id = await makeClient(page, baseURL!, `Quiet Lake ${info.project.name}`, "");
  await page.goto(`/clients/${id}?tab=payments`);
  await expect(page.getByText("Price not set")).toBeVisible();
  await expect(page.getByText("Paid", { exact: true })).toHaveCount(0);

  const renewal = { startDate: addDays(now, 4), endDate: addDays(now, 34), dueDate: addDays(now, 4), package: { post: 1 }, price: "1" };
  for (const who of ["hr", "manager", "creator"]) {
    await login(page, baseURL!, who);
    expect((await page.request.post(`/api/clients/${id}/renew`, { headers: origin, data: renewal })).status()).toBe(403);
    expect((await page.request.post(`/api/clients/${id}/end`, { headers: origin, data: { decision: "stop" } })).status()).toBe(403);
  }
  await login(page, baseURL!, "manager");
  await page.goto("/payments");
  await expect(heading(page, "Content")).toBeVisible();
  await page.goto(`/clients/${id}?tab=payments`);
  await expect(page.getByRole("link", { name: "Payments" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Renewal" })).toContainText("Waiting for the owner to renew");
  expect(await page.content()).not.toMatch(/₹|Price not set/);
});
