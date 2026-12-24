import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn, heading } from "./helpers";

/** Checks a screen against the WCAG 2.2 A and AA rules that can be tested automatically. */
async function check(page: Page, where: string) {
  // Colours are measured, so wait for fades to finish.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => (a.effect?.getTiming().iterations === Infinity ? null : a.finished.catch(() => null)))));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).join(" | ")}`), where).toEqual([]);
}

test("every screen follows the accessibility rules", async ({ page }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  await page.goto("/login");
  await check(page, "sign in");
  await page.goto("/a/not-a-real-link");
  await check(page, "ended approval link");
  await page.goto("/join/not-a-real-link");
  await check(page, "ended join link");
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  await check(page, "dashboard");
  for (const path of ["/clients", "/clients/new", "/content", "/content?view=calendar", "/content?view=board", "/my-tasks", "/payments", "/team", "/import", "/notifications", "/account"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await check(page, path);
  }
  await page.goto("/clients");
  const client = await page.locator('a[href^="/clients/"]:not([href="/clients/new"])').first().getAttribute("href");
  for (const view of ["table", "calendar", "board"]) {
    await page.goto(`${client}?view=${view}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await check(page, `client ${view}`);
  }
  await page.goto(`${client}?view=board`);
  await page.locator("main button.block.text-left").filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await check(page, "post panel");
  await page.goto("/payments");
  await page.getByRole("button", { name: /^Add payment/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await check(page, "payment dialog");
});
