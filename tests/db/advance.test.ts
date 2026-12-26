import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { moneyNow } from "../../src/lib/dashboard";
import { chargeSchema, partOf, type Charge } from "../../src/lib/payments";

const base = { price: "20,000", discount: "", dueDate: "2026-12-24" };
const advance = { id: randomUUID(), amount: "10,000", paidOn: "2026-12-20", method: "upi" };

describe("a price with an advance", () => {
  test("the usual parts, to the nearest rupee", () => {
    expect([20, 30, 50, 100].map((percent) => partOf(2_000_000, percent))).toEqual([400_000, 600_000, 1_000_000, 2_000_000]);
    expect(partOf(999_900, 50)).toBe(500_000);
  });
  test("the advance is optional", () => {
    expect(chargeSchema.parse(base)).toEqual({ price: 2_000_000, discount: 0, dueDate: "2026-12-24" });
    expect(chargeSchema.parse({ ...base, advance }).advance?.amount).toBe(1_000_000);
  });
  test("an advance needs a price and an amount", () => {
    const paths = (input: unknown) => chargeSchema.safeParse(input).error?.issues.map((issue) => issue.path[0]);
    expect(paths({ ...base, price: "", advance })).toEqual(["price"]);
    expect(paths({ ...base, advance: { ...advance, amount: "0" } })).toEqual(["advance"]);
    expect(paths({ ...base, advance: { ...advance, amount: "" } })).toContain("advance");
  });
  test("the dashboard counts only months running today, and never more than was asked", () => {
    const month = (values: Partial<Charge>): Charge => ({
      cycleId: "", clientId: "", clientName: "", clientLogo: null, current: true, start: "2026-12-01", end: "2027-01-01", price: 100, discount: 0, dueDate: null, received: 0, ...values,
    });
    const months = [month({ received: 40, discount: 20 }), month({ received: 150 }), month({ price: null, received: 5 }), month({ start: "2026-11-01", end: "2026-12-01", received: 9 })];
    expect(moneyNow(months, "2026-12-26")).toEqual({ asked: 180, received: 140 });
  });
});
