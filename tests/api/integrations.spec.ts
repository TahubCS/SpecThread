import { expect, test } from "@playwright/test";
import { connectionSummary, groupIntegrationProjects, PLANNED_INTEGRATIONS, type IntegrationProject } from "../../app/web/src/lib/integrations";

// US-42 (ADR-073): how the Integrations page groups and counts projects, without a browser.

const project = (id: string, teamId: string, teamName: string, name: string, archived = false,
  repository: IntegrationProject["repository"] = { state: "none" }): IntegrationProject => ({ id, name, teamId, teamName, archived, repository });

test("projects are grouped by team name, active ones first and then by name", () => {
  const groups = groupIntegrationProjects([
    project("1", "t-b", "Product", "Zeta"),
    project("2", "t-a", "Agency", "Site"),
    project("3", "t-b", "Product", "Alpha", true),
    project("4", "t-b", "Product", "Beta"),
  ]);
  expect(groups.map(group => group.teamName)).toEqual(["Agency", "Product"]);
  expect(groups[1].projects.map(item => item.name)).toEqual(["Beta", "Zeta", "Alpha"]);
  expect(groupIntegrationProjects([])).toEqual([]);
});

test("teams with the same name stay apart, ordered by ID", () => {
  const groups = groupIntegrationProjects([project("1", "t-2", "Same", "B"), project("2", "t-1", "Same", "A")]);
  expect(groups.map(group => group.teamId)).toEqual(["t-1", "t-2"]);
});

test("the summary counts connected active projects and ignores archived ones", () => {
  expect(connectionSummary([])).toBe("No active projects");
  expect(connectionSummary([project("1", "t", "T", "A", true, { state: "connected", fullName: "a/b" })])).toBe("No active projects");
  expect(connectionSummary([project("1", "t", "T", "A", false, { state: "connected", fullName: "a/b" })])).toBe("1 of 1 active project connected");
  expect(connectionSummary([
    project("1", "t", "T", "A", false, { state: "connected", fullName: "a/b" }),
    project("2", "t", "T", "B", false, { state: "unreadable" }),
    project("3", "t", "T", "C"),
  ])).toBe("1 of 3 active projects connected");
});

test("planned services are Atlassian and GitLab, described without promising a date", () => {
  expect(PLANNED_INTEGRATIONS.map(service => service.name)).toEqual(["Atlassian (Jira)", "GitLab"]);
  for (const service of PLANNED_INTEGRATIONS) expect(service.text).toMatch(/^Would /);
});
