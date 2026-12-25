import { expect, test } from "@playwright/test";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";
import { addDays, today } from "../../src/lib/dates";
import { checkLayout, heading, signIn } from "./helpers";

test("the owner sees every client, and yesterday's unposted post is late", async ({ page, baseURL }, info) => {
  const now = today();
  const origin = { origin: baseURL! };
  const name = `Amber Studio ${info.project.name}`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const made = await page.request.post("/api/clients", {
    headers: origin,
    data: {
      profile: { name, platforms: ["instagram"], brandColors: [] },
      package: { story: 1 },
      dates: { startDate: addDays(now, -10), endDate: addDays(now, 20) },
      billing: { price: "30000", dueDate: addDays(now, -2), advance: "", advanceDate: now, advanceMethod: "upi" },
    },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const { id } = await made.json();
  const post = await page.request.post("/api/posts", {
    headers: origin,
    data: { clientId: id, type: "post", date: addDays(now, -1), topic: "Yesterday's idea", assigneeId: null },
  });
  expect(post.ok(), await post.text()).toBe(true);

  await page.goto("/dashboard");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("dashboard.png"), fullPage: true, animations: "disabled" });
  const clients = page.getByRole("region", { name: "Clients" });
  await expect(clients.getByRole("link", { name: /Sample Clinic/ })).toBeVisible();
  await clients.getByLabel("Search clients").fill("amber");
  const row = clients.getByRole("link", { name: new RegExp(name) });
  await expect(row).toContainText("₹30,000 due");
  await expect(row).toContainText("Overdue");
  await expect(row).toContainText(/Late\s*1/);
  await expect(clients.getByRole("link", { name: /Sample Clinic/ })).toHaveCount(0);
  await clients.getByLabel("Search clients").fill("");

  await clients.getByRole("combobox", { name: "Sort by" }).selectOption({ label: "Name" });
  await expect(clients.getByRole("listitem").first()).toContainText("Amber Studio");

  // Each kind of work is one line, and opens the work itself.
  const todo = page.getByRole("region", { name: "To do" });
  await todo.getByRole("link", { name: /to collect/ }).click();
  await expect(heading(page, "Payments")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Overdue/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("main").getByRole("listitem").filter({ hasText: name })).toContainText("₹30,000 due");
  await page.goto("/dashboard");
  await expect(todo.getByRole("link", { name: /posts? late/ })).toHaveCount(1);
  await todo.getByRole("link", { name: /posts? late/ }).click();
  await expect(heading(page, "Content")).toBeVisible();
  await expect(page.getByText("Yesterday's idea").filter({ visible: true }).first()).toBeVisible();
});

test("the dashboard is for the owner only", async ({ page, baseURL }) => {
  for (const [who, home] of [["hr", "Clients"], ["manager", "Content"], ["creator", "My tasks"]]) {
    await page.request.post("/api/auth/login", { headers: { origin: baseURL! }, data: { email: `${who}@example.com`, password: DEMO_PASSWORD } });
    await page.goto("/dashboard");
    await expect(heading(page, home)).toBeVisible();
  }
});
