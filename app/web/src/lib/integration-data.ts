import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { apiFetch } from "./api";
import { auth } from "./auth";
import type { IntegrationProject, RepositoryState } from "./integrations";
import { parseProjects } from "./projects";
import { parseProjectRepository } from "./repositories";
import { enabledProviders } from "./sign-in-methods";
import { parseTeamProject } from "./team-projects";
import { getTeams, requireTeamSession } from "./teams";

const PATH = "/settings/integrations";

/** A project's repository, or "unreadable" when the API fails for that project alone, so one failure doesn't hide the rest. */
async function readRepository(projectId: string): Promise<RepositoryState> {
  try {
    const response = await apiFetch(`/projects/${projectId}/repository`);
    if (!response.ok) {
      console.error(`Integrations: GET /projects/:id/repository returned ${response.status}.`);
      return { state: "unreadable" };
    }
    const repository = parseProjectRepository(await response.json());
    return repository ? { state: "connected", fullName: repository.fullName } : { state: "none" };
  } catch (error) {
    console.error("Integrations: reading a repository failed", error instanceof Error ? error.name : "unknown error");
    return { state: "unreadable" };
  }
}

/** The archived projects of one team. Their own list, because /projects lists active projects only. */
async function archivedProjects(teamId: string) {
  const response = await apiFetch(`/teams/${teamId}/projects?archived=true`);
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(PATH)}`);
  if (!response.ok) throw new Error(`GET /teams projects returned ${response.status}.`);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected project list.");
  return value.map(item => parseTeamProject(item, teamId, true));
}

/**
 * Loads the Integrations page (US-42): whether the user's GitHub sign-in is linked and enabled
 * here, and every project of their teams, archived ones included, with its repository. Reads
 * only; nothing is connected or changed from this page.
 */
export async function loadIntegrations() {
  await requireTeamSession(PATH);
  const requestHeaders = await headers();
  const [accounts, activeResponse, teams] = await Promise.all([
    auth.api.listUserAccounts({ headers: requestHeaders }), apiFetch("/projects"), getTeams(),
  ]);
  if (activeResponse.status === 401) redirect(`/login?next=${encodeURIComponent(PATH)}`);
  if (!activeResponse.ok) throw new Error(`List projects returned ${activeResponse.status}.`);
  const active = parseProjects(await activeResponse.json());
  const archived = (await Promise.all(teams.map(team => archivedProjects(team.id)))).flat();
  const all = [
    ...active.map(project => ({ id: project.id, name: project.name, teamId: project.teamId, teamName: project.teamName, archived: false })),
    ...archived.map(project => ({ id: project.id, name: project.name, teamId: project.teamId, teamName: project.teamName, archived: true })),
  ];
  const repositories = await Promise.all(all.map(project => readRepository(project.id)));
  const projects: IntegrationProject[] = all.map((project, index) => ({ ...project, repository: repositories[index] }));
  return {
    gitHubLinked: accounts.some(account => account.providerId === "github"),
    gitHubEnabled: enabledProviders(["github"], auth.options.socialProviders).length > 0,
    projects,
  };
}
