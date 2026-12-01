import "server-only";
import { notFound, redirect } from "next/navigation";
import { parseTeamProject, type TeamProject } from "./team-types";
import { readWithTeam } from "./teams";

/** Team pages validate both the API shape and its requested team/archive scope. */
export async function getTeamProjects(teamId: string, archived = false): Promise<TeamProject[]> {
  const { response } = await readWithTeam(teamId, `/teams/${teamId}/projects?archived=${archived}`);
  if (response.status === 401) redirect("/login");
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("Team projects could not be loaded.");
  const value: unknown = await response.json();
  if (!Array.isArray(value)) throw new Error("Invalid team projects response.");
  return value.map(item => parseTeamProject(item, teamId, archived));
}
