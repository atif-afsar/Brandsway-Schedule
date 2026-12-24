import { expect, test, type Page } from "@playwright/test";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";

async function signIn(page: Page, person: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${person}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

/** Every screen must fit its width and give fingers enough room. */
async function checkLayout(page: Page) {
  const report = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>("button, a[href], input:not([type=checkbox]):not([type=hidden]), [role=menuitem]")]
      .filter((el) => el.checkVisibility() && !el.closest(".sr-only, [data-sonner-toaster], nextjs-portal"))
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.innerText, height: el.getBoundingClientRect().height }))
      .filter((el) => el.height < 43.5);
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, small };
  });
  expect(report).toEqual({ overflow: 0, small: [] });
}

test("each role lands on its own page and sees only its own menu", async ({ page }, info) => {
  const expected = {
    owner: ["Dashboard", ["Content", "Clients", "Payments", "Import", "Team"]],
    manager: ["Content", ["My tasks", "Clients", "Import"]],
    hr: ["Clients", ["Payments", "Import"]],
    creator: ["My tasks", []],
  } as const;
  for (const [person, [home, others]] of Object.entries(expected)) {
    await signIn(page, person);
    await expect(heading(page, home)).toBeVisible();
    await checkLayout(page);
    await page.screenshot({ path: info.outputPath(`home-${person}.png`), animations: "disabled" });
    const nav = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
    if (info.project.name === "laptop") {
      await expect(nav.getByRole("link")).toHaveCount(others.length + 1);
      for (const name of others) await expect(nav.getByRole("link", { name })).toBeVisible();
    }
    if (person !== "owner") {
      await page.goto("/team");
      await expect(heading(page, home)).toBeVisible();
    }
    if (person === "manager" || person === "creator") {
      await page.goto("/payments");
      await expect(heading(page, home)).toBeVisible();
    }
    await page.context().clearCookies();
  }
});

test("wrong password and empty form show clear messages", async ({ page }, info) => {
  await signIn(page, "owner", "not-the-password");
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("login-error.png"), animations: "disabled" });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a full email")).toBeVisible();
  await expect(page.getByLabel("Email")).toBeFocused();
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  for (const path of ["/", "/team", "/account", "/payments"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("owner invites, edits, resets and deactivates a person", async ({ page, browser }, info) => {
  const email = `priya.${info.project.name}@example.com`;
  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  await page.goto("/team");
  await expect(heading(page, "Team")).toBeVisible();
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("team.png"), fullPage: true, animations: "disabled" });

  await page.getByRole("button", { name: "Invite someone" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create invite link" }).click();
  await expect(dialog.getByText("Enter their name")).toBeVisible();
  await expect(dialog.getByText("Choose at least one role")).toBeVisible();
  await page.screenshot({ path: info.outputPath("invite.png"), animations: "disabled" });
  await dialog.getByLabel("Full name").fill("Priya Menon");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("checkbox", { name: /Creator/ }).check();
  await dialog.getByRole("button", { name: "Create invite link" }).click();
  const link = await dialog.getByLabel("Link").inputValue();
  await expect(dialog.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=Hi%20Priya/);
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("invite-link.png"), animations: "disabled" });
  await dialog.getByRole("button", { name: "Close" }).click();

  const guestContext = await browser.newContext({ viewport: page.viewportSize() });
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expect(heading(guest, "Welcome, Priya")).toBeVisible();
  await checkLayout(guest);
  await guest.screenshot({ path: info.outputPath("join.png"), animations: "disabled" });
  await guest.getByLabel("New password").fill("short");
  await guest.getByRole("button", { name: "Join the team" }).click();
  await expect(guest.getByText("Use at least 10 characters")).toBeVisible();
  await guest.getByLabel("New password").fill("four quiet words here");
  await guest.getByRole("button", { name: "Join the team" }).click();
  await expect(heading(guest, "My tasks")).toBeVisible();

  const used = await browser.newPage();
  await used.goto(link);
  await expect(heading(used, "This link no longer works")).toBeVisible();
  await used.close();

  const row = page.getByRole("listitem").filter({ hasText: email });
  await page.reload();
  await expect(row).toContainText("Active");
  await row.getByRole("button", { name: /Options/ }).click();
  await page.screenshot({ path: info.outputPath("menu.png"), animations: "disabled" });
  await page.getByRole("menuitem", { name: "Edit details and roles" }).click();
  await dialog.getByRole("checkbox", { name: /HR/ }).check();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toContainText("HR, Creator");
  await guest.goto("/");
  await expect(heading(guest, "Clients")).toBeVisible();

  await row.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("menuitem", { name: "Reset password" }).click();
  await expect(dialog.getByLabel("Link")).toHaveValue(/\/join\//);
  await page.keyboard.press("Escape");

  await row.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("menuitem", { name: "Deactivate" }).click();
  await page.screenshot({ path: info.outputPath("deactivate.png"), animations: "disabled" });
  await dialog.getByRole("button", { name: "Deactivate" }).click();
  await expect(row).toContainText("Deactivated");
  await guest.goto("/");
  await expect(guest).toHaveURL(/\/login$/);
  await guestContext.close();
});

test("changing a password works and is checked", async ({ page }, info) => {
  await signIn(page, "both");
  await expect(heading(page, "Content")).toBeVisible();
  await page.goto("/account");
  await checkLayout(page);
  await page.screenshot({ path: info.outputPath("account.png"), fullPage: true, animations: "disabled" });
  const change = async (current: string, next: string) => {
    await page.getByLabel("Current password").fill(current);
    await page.getByLabel("New password").fill(next);
    await page.getByRole("button", { name: "Change password" }).click();
  };
  await change("wrong-password", "another-password");
  await expect(page.getByText("Your current password isn't right")).toBeVisible();
  await change(DEMO_PASSWORD, "another-password");
  await expect(page.getByText("Password changed")).toBeVisible();
  await change("another-password", DEMO_PASSWORD); // Leaves the account as the next run expects.
});

test("the API refuses the wrong role, other websites and signed-out callers", async ({ page, baseURL }) => {
  const origin = { origin: baseURL! };
  const person = { fullName: "X", email: "x@example.com", roles: ["owner"] };
  expect((await page.request.get("/api/team")).status()).toBe(401);
  for (const role of ["manager", "hr", "creator"]) {
    await page.request.post("/api/auth/login", { headers: origin, data: { email: `${role}@example.com`, password: DEMO_PASSWORD } });
    expect((await page.request.get("/api/team")).status(), role).toBe(403);
    expect((await page.request.post("/api/team", { headers: origin, data: person })).status(), role).toBe(403);
  }
  await page.request.post("/api/auth/login", { headers: origin, data: { email: "owner@example.com", password: DEMO_PASSWORD } });
  expect((await page.request.get("/api/team")).status()).toBe(200);
  const foreign = await page.request.post("/api/team", { headers: { origin: "https://evil.example" }, data: person });
  expect(foreign.status()).toBe(403);
});
