import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch } from "./api";
import { totalRequirements } from "./getting-started";
import { parseProjects, type Project } from "./projects";
import { parseProjectRepository } from "./repositories";
import { getTeams } from "./teams";

/** A project and its repository's full name; `repository` is null when none is connected and "unreadable" when the API failed. */
export type SetupProject = Project & { repository: string | null | "unreadable" };

/** One project's repository; a failure is reported on that project only. */
async function repositoryOf(projectId: string): Promise<string | null | "unreadable"> {
  try {
    const response = await apiFetch(`/projects/${projectId}/repository`);
    if (!response.ok) {
      console.error(`Getting started: GET /projects/:id/repository returned ${response.status}.`);
      return "unreadable";
    }
    return parseProjectRepository(await response.json())?.fullName ?? null;
  } catch (error) {
    console.error("Getting started: reading a repository failed", error instanceof Error ? error.name : "unknown error");
    return "unreadable";
  }
}

/**
 * Loads what the getting-started pages need (US-44): the user's teams and active projects, each
 * project's repository, and the total of active requirements. Reads existing endpoints only.
 */
export const loadSetup = cache(async (path: string) => {
  const [teams, response] = await Promise.all([getTeams(), apiFetch("/projects")]);
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!response.ok) throw new Error(`List projects returned ${response.status}.`);
  const value: unknown = await response.json();
  const requirements = totalRequirements(value);
  const listed = parseProjects(value).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const repositories = await Promise.all(listed.map(project => repositoryOf(project.id)));
  const projects: SetupProject[] = listed.map((project, index) => ({ ...project, repository: repositories[index] }));
  return { teams, projects, requirements };
});
