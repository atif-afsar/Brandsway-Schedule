import { describe, expect, test } from "vitest";
import { withoutOldUnpriced } from "../../src/lib/payments";
import { moneyOf, reasonsFor, type Overview } from "../../src/lib/dashboard";

const calm: Overview = {
  id: "1", name: "Demo", logo: null, status: "active", cycle: null, renewal: "early", late: 0, risk: 0, waiting: 0,
  due: 0, overdue: 0, pay: "paid", unpriced: 0, touched: null,
};
const at = Date.parse("2026-12-24T10:00:00Z");
const touched = (hours: number) => ({ at: new Date(at - hours * 3_600_000).toISOString(), by: "Demo" });

describe("needs attention", () => {
  test("a client on track needs nothing", () => expect(reasonsFor(calm, at)).toEqual([]));
  test("reasons follow the order in the PRD", () => {
    const busy = { ...calm, renewal: "undecided" as const, overdue: 1, late: 1, risk: 1, unpriced: 1, touched: touched(100) };
    expect(reasonsFor(busy, at)).toEqual(["undecided", "overdue", "late", "risk", "unpriced", "quiet"]);
  });
  test("not updated needs late or at-risk posts and three quiet days", () => {
    expect(reasonsFor({ ...calm, touched: touched(100) }, at)).toEqual([]);
    expect(reasonsFor({ ...calm, late: 1, touched: touched(71) }, at)).toEqual(["late"]);
    expect(reasonsFor({ ...calm, late: 1, touched: touched(73) }, at)).toEqual(["late", "quiet"]);
  });
  test("an old unpaid month counts even when the new one is paid", () => {
    const charge = { cycleId: "", clientId: "", clientName: "", clientLogo: null, current: true, start: "", end: "", discount: 0, dueDate: "2026-12-01" };
    const money = moneyOf([{ ...charge, price: 100, received: 100 }, { ...charge, price: 100, received: 40 }, { ...charge, price: null, received: 0, start: "2026-12-01" }], "2026-12-24");
    expect(money).toEqual({ due: 60, overdue: 60, pay: "overdue", unpriced: 1 });
  });
  test("only the newest month of a client who is still here asks for a price", () => {
    const empty = { cycleId: "", clientId: "a", clientName: "", clientLogo: null, current: true, end: "", discount: 0, dueDate: null, price: null, received: 0 };
    const months = [{ ...empty, start: "2026-12-01" }, { ...empty, start: "2026-11-01" }, { ...empty, start: "2026-10-01", received: 5 }];
    expect(withoutOldUnpriced(months).map((month) => month.start)).toEqual(["2026-12-01", "2026-10-01"]);
    expect(withoutOldUnpriced([{ ...empty, start: "2026-12-01", current: false }])).toEqual([]);
  });
});
