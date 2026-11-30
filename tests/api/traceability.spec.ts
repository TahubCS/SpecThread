import { expect, test } from "@playwright/test";
import type { RequirementSummary } from "../../app/web/src/lib/projects";
import { MATRIX_CELL_TEXT, traceabilityMatrix } from "../../app/web/src/lib/traceability";

// The traceability matrix (US-49) is built from the requirement list, so it is checked without a browser.

const requirement = (id: string, extra: Partial<RequirementSummary>): RequirementSummary => ({
  id, projectId: "p1", title: id, version: 1, createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z", archivedAt: null,
  evidenceCount: 0, review: null, milestone: null, criteriaVersion: 1, evidenceComplete: false, evidenceMissing: [], sharedPullRequests: [], ...extra,
});

test("each part of the rule reads met or missing, Evidence complete follows the API, and the decision reads as in the list", () => {
  const rows = traceabilityMatrix([
    requirement("partial", { evidenceMissing: ["passing_checks", "release"] }),
    requirement("complete", { evidenceComplete: true, review: {
      decision: "accepted", decidedBy: "u2", decidedAt: "2026-09-10T00:00:00Z", outdated: true, criteriaChanged: false, criteriaVersion: 1 } }),
    requirement("older-api", {}),
  ]);
  expect(rows.map(row => [row.requirement.id, row.parts, row.complete, row.decision.text])).toEqual([
    ["partial", { issue: "met", merged_pull_request: "met", passing_checks: "missing", release: "missing" }, "missing", "Not reviewed"],
    ["complete", { issue: "met", merged_pull_request: "met", passing_checks: "met", release: "met" }, "met", "Accepted, outdated"],
    // The API sent no evidence status: nothing is claimed missing.
    ["older-api", { issue: "unknown", merged_pull_request: "unknown", passing_checks: "unknown", release: "unknown" }, "unknown", "Not reviewed"],
  ]);
  expect(Object.values(MATRIX_CELL_TEXT)).toEqual(["Met", "Missing", "Not available"]);
  expect(traceabilityMatrix([])).toEqual([]);
});
