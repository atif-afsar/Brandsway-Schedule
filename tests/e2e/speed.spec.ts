import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { heading, signIn } from "./helpers";
import { testUrl } from "../db/setup";

test.setTimeout(180_000);
test("50 clients and 10,000 posts open within 2 seconds on 4G", async ({ page }, info) => {
  // Runs last, so the extra data never reaches the other tests.
  test.skip(info.project.name !== "phone");
  const db = new Client({ connectionString: testUrl("ADMIN_DATABASE_URL") });
  await db.connect();
  await db.query(`
    with me as (select id, agency_id from profiles where full_name = 'Kabir Rao'),
    c as (insert into clients (agency_id, name, platforms, billing_day)
          select agency_id, 'Speed client ' || n, '{instagram}', 1 from me, generate_series(1, 50) n returning id, agency_id),
    y as (insert into cycles (agency_id, client_id, start_date, end_date, status)
          select c.agency_id, c.id, (current_date - 5 - m * 30), (current_date + 25 - m * 30), case m when 0 then 'active' else 'completed' end::cycle_status
          from c, generate_series(0, 9) m returning id, client_id, agency_id, start_date, status),
    b as (insert into cycle_billing (agency_id, cycle_id, price_paise, due_date) select agency_id, id, 2000000, start_date from y),
    p as (insert into posts (agency_id, client_id, cycle_id, type, topic, publish_date, status)
          select y.agency_id, y.client_id, y.id, 'post', 'Speed post ' || n, y.start_date + n, case when y.status = 'active' then 'idea' else 'posted' end::post_status
          from y, generate_series(1, 20) n returning id, agency_id, client_id)
    insert into activity_log (agency_id, actor_id, actor_label, entity_type, entity_id, client_id, action)
    select p.agency_id, me.id, 'Kabir Rao', 'post', p.id, p.client_id, 'post_created' from p, me, generate_series(1, 3)`);
  await db.query("analyze");
  expect((await db.query("select count(*)::int as n from posts")).rows[0].n).toBeGreaterThanOrEqual(10_000);
  await db.end();

  await signIn(page, "owner");
  await expect(heading(page, "Dashboard")).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  // Chrome's "Fast 4G" profile, and a mid-range phone's processor.
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9e6 * 0.9) / 8, uploadThroughput: (1.5e6 * 0.9) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  for (const [path, name] of [["/dashboard", "Dashboard"], ["/content", "Content"], ["/clients", "Clients"], ["/payments", "Payments"]]) {
    for (const cache of ["first visit", "return visit"]) {
      if (cache === "first visit") await cdp.send("Network.clearBrowserCache");
      await page.goto(path, { waitUntil: "load" });
      await expect(heading(page, name)).toBeVisible();
      const ms = await page.evaluate(() => {
        const [nav] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
        return { load: Math.round(nav.loadEventEnd), server: Math.round(nav.responseStart), kb: Math.round(performance.getEntriesByType("resource").reduce((n, r) => n + (r as PerformanceResourceTiming).transferSize, nav.transferSize) / 1024) };
      });
      console.log(path, cache, ms);
      if (path === "/dashboard") expect(ms.load).toBeLessThan(2000);
    }
  }
});
