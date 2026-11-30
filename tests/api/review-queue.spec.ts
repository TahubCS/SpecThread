import { expect, test } from "@playwright/test";
import type { Project, RequirementSummary } from "../../app/web/src/lib/projects";
import {
  canReviewIn, decisionCounts, groupQueueByProject, reviewQueue, waitingIn, waitingReason, waitingText,
} from "../../app/web/src/lib/review-queue";
import type { ReviewSummary } from "../../app/web/src/lib/reviews";

// The requirements waiting for a decision across projects (US-48), checked without a browser.

const project = (id: string, teamRole: Project["teamRole"], archivedAt: string | null = null): Project =>
  ({ id, name: `Project ${id}`, ownerUserId: "u1", createdAt: "2026-09-01T00:00:00Z", archivedAt, teamId: "t1", teamName: "Acme", teamRole });
const decision = (overrides: Partial<ReviewSummary> = {}): ReviewSummary =>
  ({ decision: "accepted", decidedBy: "u2", decidedAt: "2026-09-10T00:00:00Z", outdated: false, criteriaChanged: false, criteriaVersion: 1, ...overrides });
const requirement = (id: string, projectId: string, review: ReviewSummary | null, updatedAt: string, extra: Partial<RequirementSummary> = {}): RequirementSummary => ({
  id, projectId, title: `Requirement ${id}`, version: 1, createdAt: "2026-09-01T00:00:00Z", updatedAt, archivedAt: null, evidenceCount: 0, review,
  milestone: null, criteriaVersion: 1, evidenceComplete: false, evidenceMissing: ["issue"], sharedPullRequests: [], ...extra,
});

test("a requirement waits when it has no decision, its criteria changed, or it changed since; a current decision of any kind doesn't", () => {
  expect(waitingReason(null)).toBe("not_reviewed");
  expect(waitingReason(decision({ criteriaChanged: true, outdated: true }))).toBe("needs_review");
  expect(waitingReason(decision({ outdated: true }))).toBe("outdated");
  for (const kind of ["accepted", "rejected", "more_evidence"] as const) expect(waitingReason(decision({ decision: kind }))).toBeNull();
});

test("only active projects where the role records decisions count", () => {
  for (const role of ["owner", "admin", "member", "reviewer"] as const) expect(canReviewIn(project("p", role)), role).toBe(true);
  expect(canReviewIn(project("p", "observer"))).toBe(false);
  expect(canReviewIn(project("p", "reviewer", "2026-10-01T00:00:00Z"))).toBe(false);
});

test("the queue puts Evidence complete first, then the longest-waiting, and leaves out what isn't waiting or can't be reviewed", () => {
  const [a, b, c, d] = [project("a", "reviewer"), project("b", "owner"), project("c", "observer"), project("d", "member", "2026-10-01T00:00:00Z")];
  const queue = reviewQueue([
    { project: a, requirements: [
      requirement("a1", "a", null, "2026-09-05T00:00:00Z"),
      requirement("a2", "a", decision(), "2026-09-01T00:00:00Z"),
      requirement("a3", "a", decision({ outdated: true }), "2026-09-03T00:00:00Z", { evidenceComplete: true, evidenceMissing: [] }),
      requirement("a4", "a", null, "2026-09-01T00:00:00Z", { archivedAt: "2026-09-02T00:00:00Z" }),
    ] },
    { project: b, requirements: [
      requirement("b1", "b", decision({ criteriaChanged: true }), "2026-09-02T00:00:00Z"),
      requirement("b2", "b", decision({ decision: "more_evidence" }), "2026-09-01T00:00:00Z"),
    ] },
    { project: c, requirements: [requirement("c1", "c", null, "2026-09-01T00:00:00Z")] },
    { project: d, requirements: [requirement("d1", "d", null, "2026-09-01T00:00:00Z")] },
  ]);
  expect(queue.map(item => [item.requirement.id, item.reason])).toEqual([["a3", "outdated"], ["b1", "needs_review"], ["a1", "not_reviewed"]]);
  expect(groupQueueByProject(queue).map(group => [group.project.id, group.items.map(item => item.requirement.id)]))
    .toEqual([["a", ["a3", "a1"]], ["b", ["b1"]]]);
  expect(waitingText(queue)).toBe("1 not reviewed, 1 criteria changed, 1 changed since the decision");
  expect(waitingText(queue.filter(item => item.reason === "not_reviewed"))).toBe("1 not reviewed");
  expect(reviewQueue([])).toEqual([]);
});

test("one project's waiting list ignores the reader's role, and its counts put every active requirement in one place", () => {
  const requirements = [
    requirement("r1", "p", null, "2026-09-05T00:00:00Z"),
    requirement("r2", "p", decision({ outdated: true }), "2026-09-03T00:00:00Z", { evidenceComplete: true, evidenceMissing: [] }),
    requirement("r3", "p", decision(), "2026-09-02T00:00:00Z"),
    requirement("r4", "p", decision({ decision: "rejected" }), "2026-09-02T00:00:00Z"),
    requirement("r5", "p", decision({ decision: "more_evidence" }), "2026-09-02T00:00:00Z"),
    requirement("r6", "p", decision({ decision: "more_evidence", criteriaChanged: true }), "2026-09-01T00:00:00Z"),
    requirement("r7", "p", null, "2026-09-01T00:00:00Z", { archivedAt: "2026-10-01T00:00:00Z" }),
  ];
  // Evidence complete first, then the longest-waiting.
  expect(waitingIn(requirements).map(item => [item.requirement.id, item.reason])).toEqual([["r2", "outdated"], ["r6", "needs_review"], ["r1", "not_reviewed"]]);
  expect(decisionCounts(requirements)).toEqual({ waiting: 3, accepted: 1, rejected: 1, more_evidence: 1 });
  expect(decisionCounts([])).toEqual({ waiting: 0, accepted: 0, rejected: 0, more_evidence: 0 });
});
