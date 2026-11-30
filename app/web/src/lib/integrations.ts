/**
 * What the Integrations page shows (US-42, ADR-073): the user's GitHub sign-in and, for each of
 * their projects, the repository it is connected to. Pure functions, so they are tested without
 * a browser; the loader is in integration-data.ts.
 */

/** A project's repository as the page reports it. "unreadable" means the API could not say. */
export type RepositoryState =
  | { state: "connected"; fullName: string }
  | { state: "none" }
  | { state: "unreadable" };

export type IntegrationProject = {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  archived: boolean;
  repository: RepositoryState;
};

export type IntegrationTeam = { teamId: string; teamName: string; projects: IntegrationProject[] };

/** Groups projects by team (by name, then ID), with each team's active projects first, then by name. */
export function groupIntegrationProjects(projects: readonly IntegrationProject[]): IntegrationTeam[] {
  const teams = new Map<string, IntegrationTeam>();
  for (const project of projects) {
    const team = teams.get(project.teamId) ?? { teamId: project.teamId, teamName: project.teamName, projects: [] };
    team.projects.push(project);
    teams.set(project.teamId, team);
  }
  for (const team of teams.values()) {
    team.projects.sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  return [...teams.values()].sort((a, b) => a.teamName.localeCompare(b.teamName) || a.teamId.localeCompare(b.teamId));
}

/** Counts the active projects connected to a repository, such as "2 of 3 active projects connected". */
export function connectionSummary(projects: readonly IntegrationProject[]): string {
  const active = projects.filter(project => !project.archived);
  const connected = active.filter(project => project.repository.state === "connected").length;
  if (active.length === 0) return "No active projects";
  return `${connected} of ${active.length} active ${active.length === 1 ? "project" : "projects"} connected`;
}

/** Services planned but not available. They are shown so people know they are not supported yet. */
export const PLANNED_INTEGRATIONS = [
  { name: "Atlassian (Jira)", text: "Would link Jira issues to requirements, as GitHub issues are linked today." },
  { name: "GitLab", text: "Would connect a GitLab repository to a project in place of GitHub." },
] as const;
