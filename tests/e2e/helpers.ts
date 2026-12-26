import { expect, type Page } from "@playwright/test";
import { DEMO_PASSWORD } from "../../scripts/demo-lib";

export async function signIn(page: Page, person: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${person}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
export const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

/** Waits until nothing is sliding, growing or fading. Endless ones, such as a loading sign, do not count. */
export const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((motion) => motion.playState !== "running" || motion.effect?.getTiming().iterations === Infinity));

/** Every screen must fit its width and give fingers enough room. */
export async function checkLayout(page: Page) {
  await settled(page);
  // Elements marked data-compact grow only on touch screens.
  const report = await page.evaluate((width) => {
    const small = [...document.querySelectorAll<HTMLElement>("button, a[href], input:not([type=checkbox]):not([type=radio]):not([type=hidden]), [role=menuitem]")]
      .filter((el) => (!el.hasAttribute("data-compact") || matchMedia("(pointer: coarse)").matches) && el.checkVisibility() && !el.closest(".sr-only, [data-sonner-toaster], nextjs-portal"))
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.innerText, height: el.getBoundingClientRect().height }))
      .filter((el) => el.height < 43.5);
    return { overflow: document.documentElement.scrollWidth - width, small };
    // window.innerWidth grows with wide content on phones, so compare with the real screen.
  }, page.viewportSize()!.width);
  expect(report).toEqual({ overflow: 0, small: [] });
}

