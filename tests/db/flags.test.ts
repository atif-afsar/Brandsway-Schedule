import { describe, expect, test } from "vitest";
import { flagOf, sectionOf, stepsFor, type PostRow } from "../../src/lib/posts";
import { POST_STATUSES } from "../../src/lib/status";

const now = "2026-12-24";
const post = (date: string, status: PostRow["status"], hoursAgo = 0) =>
  ({ date, status, since: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() }) as PostRow;

describe("late and at risk", () => {
  test("yesterday and unfinished is late, even when approved", () => {
    expect(flagOf(post("2026-12-23", "idea"), now)).toBe("late");
    expect(flagOf(post("2026-12-23", "approved"), now)).toBe("late");
    expect(flagOf(post("2026-12-23", "posted"), now)).toBeNull();
    expect(flagOf(post("2026-12-23", "cancelled"), now)).toBeNull();
  });
  test("today and the next two days are at risk until approved", () => {
    expect(["2026-12-24", "2026-12-26", "2026-12-27"].map((d) => flagOf(post(d, "in_progress"), now))).toEqual(["risk", "risk", null]);
    expect(flagOf(post("2026-12-24", "approved"), now)).toBeNull();
  });
  test("a client who has had a post for over a day is waiting long", () => {
    expect(flagOf(post("2027-01-05", "sent_to_client", 25), now)).toBe("waiting");
    expect(flagOf(post("2027-01-05", "sent_to_client", 23), now)).toBeNull();
  });
});

describe("my tasks", () => {
  test("every open post is in exactly one section", () => {
    expect(sectionOf(post("2026-12-20", "changes_needed"), now)).toBe("changes");
    expect(sectionOf(post("2026-12-20", "internal_review"), now)).toBe("review");
    expect(sectionOf(post("2026-12-20", "idea"), now)).toBe("late");
    expect(sectionOf(post("2026-12-24", "idea"), now)).toBe("today");
    expect(sectionOf(post("2026-12-31", "idea"), now)).toBe("week");
    expect(sectionOf(post("2027-01-01", "idea"), now)).toBe("later");
    expect(sectionOf(post("2026-12-20", "approved"), now)).toBeNull();
  });
  test("creators are only offered moves they can make", () => {
    const offered = POST_STATUSES.flatMap((s) => stepsFor(s, false).map((step) => `${s}>${step.to}`));
    expect(offered).toEqual(["idea>in_progress", "in_progress>internal_review", "changes_needed>in_progress"]);
  });
});
