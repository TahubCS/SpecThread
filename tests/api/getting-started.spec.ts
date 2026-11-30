import { expect, test } from "@playwright/test";
import { progressText, setupSteps, totalRequirements } from "../../app/web/src/lib/getting-started";

// US-44 (ADR-074): the getting-started checklist, worked out from data, without a browser.

test("a new user with only a team has one step done, and each open step links to where it is done", () => {
  const steps = setupSteps({ teams: 1, projects: 0, connected: 0, requirements: 0, firstProjectId: null });
  expect(steps.map(step => [step.key, step.done])).toEqual([["team", true], ["project", false], ["repository", false], ["requirement", false]]);
  expect(steps.map(step => step.href)).toEqual(["/teams", "/onboarding/project", "/onboarding/repository", "/onboarding/project"]);
  expect(steps[3].action).toBe("Create a project first");
  expect(progressText(steps)).toBe("1 of 4 steps done");
});

test("every step is done once the data says so, and a first requirement goes to a project", () => {
  const steps = setupSteps({ teams: 2, projects: 3, connected: 1, requirements: 5, firstProjectId: "p-1" });
  expect(steps.every(step => step.done === true)).toBe(true);
  expect(steps[3].href).toBe("/projects/p-1/requirements/new");
  expect(progressText(steps)).toBe("4 of 4 steps done");
});

test("no team points to team creation, and a repository that couldn't be checked is neither done nor counted", () => {
  const steps = setupSteps({ teams: 0, projects: 1, connected: null, requirements: 0, firstProjectId: "p-1" });
  expect(steps[0]).toMatchObject({ done: false, href: "/teams/new", action: "Create a team" });
  expect(steps[2].done).toBeNull();
  expect(progressText(steps)).toBe("1 of 4 steps done");
});

test("requirement counts are added up only from a well-formed project list", () => {
  expect(totalRequirements([])).toBe(0);
  expect(totalRequirements([{ requirementCount: 2 }, { requirementCount: 0 }, { requirementCount: 3 }])).toBe(5);
  for (const bad of [null, {}, [{}], [{ requirementCount: -1 }], [{ requirementCount: "2" }], [{ requirementCount: 1.5 }]]) {
    expect(() => totalRequirements(bad), JSON.stringify(bad)).toThrow();
  }
});
