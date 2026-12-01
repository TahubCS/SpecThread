import { expect, test } from "@playwright/test";
import { parseEvidenceRefreshStatus } from "../../app/web/src/lib/evidence";

// The background refresh status (ADR-096) is accepted only in its documented shape, without a browser.

test("a refresh status is accepted only in the documented shape", () => {
  const idle = { updating: false, finishedAt: null, problem: null };
  expect(parseEvidenceRefreshStatus(idle)).toEqual(idle);
  const failed = { updating: false, finishedAt: "2026-12-01T10:00:00Z", problem: { status: 502, detail: "GitHub could not be reached." } };
  expect(parseEvidenceRefreshStatus({ ...failed, extra: 1 })).toEqual(failed);
  expect(parseEvidenceRefreshStatus({ ...failed, problem: { status: 409, detail: null } }).problem).toEqual({ status: 409, detail: null });
  for (const value of [null, {}, { ...idle, updating: "no" }, { ...idle, finishedAt: "soon" }, { ...idle, problem: { status: "502", detail: null } },
    { ...idle, problem: { status: 502, detail: 5 } }, { ...idle, problem: "broken" }, { updating: false, finishedAt: null }]) {
    expect(() => parseEvidenceRefreshStatus(value), JSON.stringify(value)).toThrow("unexpected refresh status");
  }
});
