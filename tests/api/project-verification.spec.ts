import { expect, test } from "@playwright/test";
import { parseProjectVerificationRuns, verificationRunCounts } from "../../app/web/src/lib/verification";

// A project's verification runs (US-56, ADR-089): validating the API's answer and counting outcomes.
const run = {
  id: "r1", requirementId: "q1", workflow: "v.yml", branch: "main", status: "completed", result: "passed", url: "https://github.com/acme/web/actions/runs/1",
  requestedBy: "u1", requestedAt: "2026-09-01T10:00:00Z", startedAt: null, completedAt: "2026-09-01T10:05:00Z", checkedAt: null,
};

test("parses a project's runs and refuses answers that don't match", () => {
  const parsed = parseProjectVerificationRuns({ runs: [{ run, requirementTitle: "Guest pays", requirementArchived: false }], more: true });
  expect(parsed).toEqual({ runs: [{ run, requirementTitle: "Guest pays", requirementArchived: false }], more: true });
  for (const [label, body] of [
    ["not an object", null],
    ["more missing", { runs: [] }],
    ["title missing", { runs: [{ run, requirementArchived: false }], more: false }],
    ["archived as text", { runs: [{ run, requirementTitle: "x", requirementArchived: "no" }], more: false }],
    ["run of the wrong shape", { runs: [{ run: { ...run, status: "done" }, requirementTitle: "x", requirementArchived: false }], more: false }],
    ["more than 100", { runs: Array.from({ length: 101 }, () => ({ run, requirementTitle: "x", requirementArchived: false })), more: true }],
  ] as const) {
    expect(() => parseProjectVerificationRuns(body), label).toThrow("The API returned unexpected verification runs.");
  }
});

test("counts runs as passed, failed, still going, or another outcome", () => {
  expect(verificationRunCounts([
    { status: "completed", result: "passed" }, { status: "completed", result: "passed" }, { status: "completed", result: "failed" },
    { status: "requested", result: null }, { status: "running", result: null },
    { status: "completed", result: "cancelled" }, { status: "completed", result: "not_started" },
  ])).toEqual({ passed: 2, failed: 1, unfinished: 2, other: 2 });
  expect(verificationRunCounts([])).toEqual({ passed: 0, failed: 0, unfinished: 0, other: 0 });
});
