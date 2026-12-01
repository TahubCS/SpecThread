import { expect, test } from "@playwright/test";
import { daysText, median, percent, projectInsights } from "../../app/web/src/lib/insights";
import type { RequirementSummary } from "../../app/web/src/lib/projects";
import type { ReviewSummary } from "../../app/web/src/lib/reviews";

// Project insights (US-58, ADR-090), computed without a browser.
const decision = (decidedAt: string, overrides: Partial<ReviewSummary> = {}): ReviewSummary =>
  ({ decision: "accepted", decidedBy: "u2", decidedAt, outdated: false, criteriaChanged: false, criteriaVersion: 1, ...overrides });
const requirement = (id: string, createdAt: string, review: ReviewSummary | null, extra: Partial<RequirementSummary> = {}): RequirementSummary => ({
  id, projectId: "p", title: `Requirement ${id}`, version: 1, createdAt, updatedAt: createdAt, archivedAt: null, evidenceCount: 0, review,
  milestone: null, criteriaVersion: 1, evidenceComplete: false, evidenceMissing: ["issue"], sharedPullRequests: [], ...extra,
});

test("medians, day counts, and shares read as the page says them", () => {
  expect(median([])).toBeNull();
  expect(median([5, 1, 3])).toBe(3);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(daysText(0.4)).toBe("less than a day");
  expect(daysText(1.2)).toBe("1 day");
  expect(daysText(11.6)).toBe("12 days");
  expect(percent(1, 3)).toBe("33%");
  expect(percent(0, 0)).toBe("0%");
});

test("insights count progress, decision and waiting times, and weekly creations in the viewer's time zone", () => {
  // Monday 2026-11-30, 03:00 UTC, which is still Sunday evening in New York.
  const now = new Date("2026-11-30T03:00:00Z");
  const insights = projectInsights([
    requirement("a", "2026-11-01T10:00:00Z", decision("2026-11-03T10:00:00Z"), { evidenceComplete: true, evidenceMissing: [] }),
    requirement("b", "2026-11-10T10:00:00Z", decision("2026-11-20T10:00:00Z", { decision: "rejected" })),
    requirement("c", "2026-11-20T10:00:00Z", null, { updatedAt: "2026-11-25T03:00:00Z" }),
    requirement("d", "2026-11-29T23:00:00Z", decision("2026-11-29T23:30:00Z", { outdated: true }), { updatedAt: "2026-11-29T03:00:00Z" }),
    requirement("e", "2026-10-01T00:00:00Z", null, { archivedAt: "2026-10-02T00:00:00Z" }),
  ], now, "America/New_York");

  expect(insights).toMatchObject({ active: 4, evidenceComplete: 1, accepted: 1, decided: 2, waiting: 2 });
  // Decided: 2 days and 10 days. Waiting: 5 days (c) and 1 day (d, changed since its decision).
  expect(insights.daysToDecision).toBe(6);
  expect(insights.medianWaitingDays).toBe(3);
  expect(insights.longestWaiting).toEqual({ title: "Requirement c", id: "c", days: 5 });
  // In New York "now" is in the week of Monday 2026-11-23; d (Nov 29, 18:00 there) falls in it too.
  expect(insights.weeks.map(week => week.start)).toEqual([
    "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23",
  ]);
  expect(insights.weeks.map(week => week.created)).toEqual([0, 0, 0, 1, 0, 1, 1, 1]);
  // Requirement a was created on Nov 1, a Sunday, which belongs to the week of Oct 26.
  expect(projectInsights([requirement("a", "2026-11-01T10:00:00Z", null)], now, "America/New_York").weeks[3]).toEqual({ start: "2026-10-26", created: 1 });
  // In UTC, the same instant is already in the week of Monday 2026-11-30.
  expect(projectInsights([], now, "UTC").weeks.at(-1)).toEqual({ start: "2026-11-30", created: 0 });
});
