import { describe, expect, test } from "vitest";
import { cycleEnd, packageTotal, spreadSlots, type Package } from "../../src/lib/cycles";
import { addDays, endsIn, isDate, weekday } from "../../src/lib/dates";
import { formatMoney, parseMoney } from "../../src/lib/money";

describe("cycle dates", () => {
  test("a 12 Nov start renews on 12 Dec", () => expect(cycleEnd("2026-11-12")).toBe("2026-12-12"));
  test("a day-30 client keeps day 30 after February", () => {
    expect(cycleEnd("2027-01-30", 30)).toBe("2027-02-28");
    expect(cycleEnd("2027-02-28", 30)).toBe("2027-03-30");
    expect(cycleEnd("2028-01-31", 31)).toBe("2028-02-29");
  });
  test("a month that starts on an unusual day never comes out longer than a month", () => {
    expect(cycleEnd("2027-01-01", 12)).toBe("2027-02-01");
    expect(cycleEnd("2027-01-20", 5)).toBe("2027-02-20");
  });
  test("December rolls into the next year", () => expect(cycleEnd("2026-12-31", 31)).toBe("2027-01-31"));
  test("bad dates are caught", () => {
    expect(isDate("2027-02-30")).toBe(false);
    expect(isDate("2028-02-29")).toBe(true);
  });
  test("month end reads naturally", () => {
    expect(endsIn("2026-12-30", "2026-12-24")).toBe("in 6 days (30 Dec)");
    expect(endsIn("2026-12-25", "2026-12-24")).toBe("tomorrow (25 Dec)");
  });
});

describe("slots", () => {
  const pack: Package = { post: 8, reel: 4, carousel: 1 };
  const count = (slots: { type: string }[], type: string) => slots.filter((slot) => slot.type === type).length;

  test("8 posts, 4 reels and 1 carousel make exactly 13, never on a Sunday", () => {
    const slots = spreadSlots(pack, "2026-11-12", "2026-12-12");
    expect(slots).toHaveLength(13);
    expect([count(slots, "post"), count(slots, "reel"), count(slots, "carousel")]).toEqual([8, 4, 1]);
    expect(slots.every((s) => weekday(s.date) !== 0 && s.date >= "2026-11-12" && s.date < "2026-12-12")).toBe(true);
    expect(new Set(slots.map((s) => s.date)).size).toBe(13);
  });
  test("they reach across the whole cycle", () => {
    const dates = spreadSlots(pack, "2026-11-12", "2026-12-12").map((s) => s.date);
    expect(dates[0] <= "2026-11-14").toBe(true);
    expect(dates[12] >= "2026-12-09").toBe(true);
  });
  test("a cycle that has begun fills from today", () => {
    const slots = spreadSlots(pack, "2026-12-12", "2027-01-12", "2026-12-24");
    expect(slots).toHaveLength(13);
    expect(slots.every((s) => s.date >= "2026-12-24")).toBe(true);
  });
  test("every start day and size stays correct for a year", () => {
    for (let day = 0; day < 366; day++) {
      const start = addDays("2027-01-01", day);
      for (const size of [{ story: 1 }, pack, { post: 40, story: 30 }] as Package[]) {
        const end = cycleEnd(start);
        const slots = spreadSlots(size, start, end);
        expect(slots).toHaveLength(packageTotal(size));
        expect(slots.every((s) => s.date >= start && s.date < end && weekday(s.date) !== 0)).toBe(true);
      }
    }
  });
  test("one leftover Sunday is still used", () => {
    expect(spreadSlots({ post: 1 }, "2026-12-20", "2026-12-21")).toEqual([{ type: "post", date: "2026-12-20" }]);
  });
});

describe("money", () => {
  test("Indian grouping", () => expect(formatMoney(12_500_000)).toBe("₹1,25,000"));
  test("typed amounts become exact paise", () => {
    expect(parseMoney("20,000")).toBe(2_000_000);
    expect(parseMoney("₹ 19.99")).toBe(1999);
    expect(["", "abc", "-5", "1.234", "1e5"].map(parseMoney)).toEqual([null, null, null, null, null]);
  });
});
