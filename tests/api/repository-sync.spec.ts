import { expect, test } from "@playwright/test";
import { parseRepositorySync, syncEventText, syncFailureText, type RepositorySyncEvent } from "../../app/web/src/lib/repository-sync";

// The Repository sync page's data and wording (ADR-102), without a browser.

const delivery = {
  id: "e1", kind: "delivery", gitHubEvent: "pull_request", requirementId: null, requirementTitle: null, result: "queued",
  refreshes: 2, failure: null, occurredAt: "2026-12-01T10:00:00Z",
} as const;
const refresh = {
  id: "e2", kind: "refresh", gitHubEvent: null, requirementId: "r1", requirementTitle: "Guest pays", result: "failed",
  refreshes: null, failure: "not_installed", occurredAt: "2026-12-01T10:00:05Z",
} as const;
const sync = { repository: "acme/web", lastDeliveryAt: "2026-12-01T10:00:00Z", failuresLast24Hours: 1, events: [refresh, delivery], more: false };

test("sync activity is accepted only in the documented shape", () => {
  expect(parseRepositorySync({ ...sync, extra: 1 })).toEqual(sync);
  expect(parseRepositorySync({ repository: null, lastDeliveryAt: null, failuresLast24Hours: 0, events: [], more: false }).repository).toBeNull();
  for (const value of [null, {}, { ...sync, failuresLast24Hours: -1 }, { ...sync, lastDeliveryAt: "soon" }, { ...sync, more: "no" },
    { ...sync, events: [{ ...delivery, result: "saved" }] }, { ...sync, events: [{ ...delivery, gitHubEvent: null }] },
    { ...sync, events: [{ ...delivery, requirementId: "r1" }] }, { ...sync, events: [{ ...refresh, failure: null }] },
    { ...sync, events: [{ ...refresh, result: "queued" }] }, { ...sync, events: [{ ...refresh, kind: "sync" }] },
    { ...sync, events: [{ ...refresh, occurredAt: 5 }] }, { ...sync, events: Array(101).fill(delivery) }]) {
    expect(() => parseRepositorySync(value), JSON.stringify(value).slice(0, 120)).toThrow("unexpected repository sync activity");
  }
});

test("each record says in plain words what happened, and a failure says why", () => {
  const text = (event: Partial<RepositorySyncEvent>) => syncEventText({ ...delivery, ...event } as RepositorySyncEvent);
  expect(text({})).toBe("GitHub reported a change to a pull request; 2 requirements queued to refresh");
  expect(text({ refreshes: 1, gitHubEvent: "issues" })).toBe("GitHub reported a change to an issue; 1 requirement queued to refresh");
  expect(text({ result: "received", refreshes: 0, gitHubEvent: "check_run" })).toBe("GitHub reported a change to a check; nothing linked here was affected");
  expect(text({ result: "dropped", refreshes: 3, gitHubEvent: "release" }))
    .toBe("GitHub reported a change to a release; 3 requirements couldn't be queued to refresh because too many were waiting");
  expect(syncEventText(refresh)).toBe("Linked evidence couldn't be refreshed: the SpecThread app is no longer installed on the repository");
  expect(syncEventText({ ...refresh, result: "saved", failure: null })).toBe("Linked evidence refreshed from GitHub");
  expect(syncEventText({ ...refresh, kind: "verification_refresh", result: "saved", failure: null })).toBe("Verification runs refreshed from GitHub");
  for (const failure of ["unavailable", "not_installed", "not_configured", "changed", "archived", "not_found", "error", "anything else"]) {
    expect(syncFailureText(failure), failure).not.toMatch(/verified|proven/i);
    expect(syncFailureText(failure).length, failure).toBeGreaterThan(10);
  }
});
