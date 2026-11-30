import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch } from "./api";
import { parseProjects, parseRequirementSummaries, type Project, type RequirementSummary } from "./projects";
import { canReviewIn, reviewQueue, type ReviewQueueItem } from "./review-queue";

/** One project's active requirements, or null when they can't be read; a failure is reported on that project only. */
async function requirementsOf(projectId: string): Promise<RequirementSummary[] | null> {
  try {
    const response = await apiFetch(`/projects/${projectId}/requirements`);
    if (!response.ok) {
      console.error(`My reviews: GET /projects/:id/requirements returned ${response.status}.`);
      return null;
    }
    return parseRequirementSummaries(await response.json());
  } catch (error) {
    console.error("My reviews: reading a project's requirements failed", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

/**
 * Loads the requirements waiting for the signed-in user's decision (US-48) from existing
 * endpoints: the user's projects, then the active requirements of each active project where the
 * user's role can record decisions. `reviewable` counts those projects; `unreadable` names the
 * ones whose requirements couldn't be read.
 */
export const loadReviewQueue = cache(async (path: string): Promise<{
  items: ReviewQueueItem[]; reviewable: number; unreadable: Project[];
}> => {
  const response = await apiFetch("/projects");
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!response.ok) throw new Error(`List projects returned ${response.status}.`);
  const projects = parseProjects(await response.json()).filter(canReviewIn);
  const lists = await Promise.all(projects.map(project => requirementsOf(project.id)));
  const entries = projects.flatMap((project, index) => lists[index] ? [{ project, requirements: lists[index] }] : []);
  return { items: reviewQueue(entries), reviewable: projects.length, unreadable: projects.filter((_, index) => lists[index] === null) };
});
