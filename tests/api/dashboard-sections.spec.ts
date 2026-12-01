import { expect, test } from "@playwright/test";
import { DASHBOARD_LIMIT, firstFew, openSetupSteps } from "../../app/web/src/lib/dashboard";
import { setupFactsOf } from "../../app/web/src/lib/getting-started";

// What the dashboard (ADR-098) picks from data the user can already read, without a browser.

test("a few items are shown, with how many more the full page has", () => {
  expect(DASHBOARD_LIMIT).toBe(5);
  expect(firstFew([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
  expect(firstFew([1, 2, 3, 4, 5, 6, 7])).toEqual({ shown: [1, 2, 3, 4, 5], more: 2 });
  expect(firstFew([])).toEqual({ shown: [], more: 0 });
});

test("only the open setup steps are shown, and none once every step is done", () => {
  const facts = { teams: 1, projects: 1, connected: 0, requirements: 0, firstProjectId: "p1" };
  const open = openSetupSteps(facts)!;
  expect(open.steps.map(step => step.key)).toEqual(["repository", "requirement"]);
  expect(open).toMatchObject({ done: 2, total: 4 });
  // A step that couldn't be checked stays shown.
  expect(openSetupSteps({ ...facts, connected: null, requirements: 3 })!.steps.map(step => step.key)).toEqual(["repository"]);
  expect(openSetupSteps({ ...facts, connected: 1, requirements: 3 })).toBeNull();
});

test("setup facts come from what was read, as on the welcome page", () => {
  const project = (id: string, teamRole: string, repository: string | null) => ({ id, teamRole, repository });
  expect(setupFactsOf({ teams: [{}], projects: [project("a", "observer", "acme/web"), project("b", "member", null)], requirements: 2 }))
    .toEqual({ teams: 1, projects: 2, connected: 1, requirements: 2, firstProjectId: "b" });
  // No repository found, and one couldn't be read: unknown rather than "none".
  expect(setupFactsOf({ teams: [], projects: [project("a", "owner", "unreadable"), project("b", "owner", null)], requirements: 0 }).connected).toBeNull();
});
