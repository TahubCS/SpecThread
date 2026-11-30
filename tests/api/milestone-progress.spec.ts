import { expect, test } from "@playwright/test";
import { MILESTONE_STATUS_TEXT, milestoneProgress } from "../../app/web/src/lib/milestone-progress";
import type { RequirementSummary } from "../../app/web/src/lib/projects";
import type { ReviewSummary } from "../../app/web/src/lib/reviews";

// Milestone progress (US-51), checked without a browser.

const decision = (overrides: Partial<ReviewSummary> = {}): ReviewSummary =>
  ({ decision: "accepted", decidedBy: "u2", decidedAt: "2026-09-10T00:00:00Z", outdated: false, criteriaChanged: false, criteriaVersion: 1, ...overrides });
const requirement = (id: string, milestone: string | null, evidenceComplete: boolean, review: ReviewSummary | null): RequirementSummary => ({
  id, projectId: "p1", title: id, version: 1, createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z", archivedAt: null,
  evidenceCount: 0, review, milestone, criteriaVersion: 1, evidenceComplete, evidenceMissing: evidenceComplete ? [] : ["release"], sharedPullRequests: [],
});

test("each milestone counts its requirements and gets one status, never Accepted unless every requirement is", () => {
  const groups = milestoneProgress(["Sprint 1", "Sprint 2", "Sprint 3"], [
    requirement("a", "Sprint 1", true, decision()),
    requirement("b", "Sprint 1", true, decision()),
    requirement("c", "Sprint 2", true, decision()),
    requirement("d", "Sprint 2", true, null),
    requirement("e", "Sprint 3", false, decision({ outdated: true })),
    requirement("f", "Sprint 3", true, decision({ decision: "rejected" })),
    requirement("g", null, false, null),
  ]);
  expect(groups).toEqual([
    { label: "Sprint 1", total: 2, evidenceComplete: 2, accepted: 2, waiting: 0, status: "accepted" },
    { label: "Sprint 2", total: 2, evidenceComplete: 2, accepted: 1, waiting: 1, status: "ready" },
    { label: "Sprint 3", total: 2, evidenceComplete: 1, accepted: 0, waiting: 1, status: "in_progress" },
    { label: null, total: 1, evidenceComplete: 0, accepted: 0, waiting: 1, status: "in_progress" },
  ]);
  expect(MILESTONE_STATUS_TEXT).toEqual({ accepted: "Accepted", ready: "Ready for sign-off", in_progress: "In progress" });
});

test("milestones keep the project's order, leave out empty ones, and an accepted-but-changed requirement keeps a milestone from Accepted", () => {
  const groups = milestoneProgress(["Later", "Sooner", "Empty"], [
    requirement("a", "Sooner", true, decision({ criteriaChanged: true })),
    requirement("b", "Later", true, decision()),
  ]);
  expect(groups.map(group => [group.label, group.status, group.waiting])).toEqual([["Later", "accepted", 0], ["Sooner", "ready", 1]]);
  expect(milestoneProgress([], [])).toEqual([]);
});
