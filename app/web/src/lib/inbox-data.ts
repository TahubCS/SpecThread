import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { apiFetch } from "./api";
import { parseMembers, parseProjects, type Project } from "./projects";
import { parseAuditTrail, type AuditEntry } from "./requirement-events";

/** One project's audit trail and member names, or null when either can't be read; a failure is reported on that project only. */
async function trailOf(projectId: string): Promise<{ entries: AuditEntry[]; names: Record<string, string> } | null> {
  try {
    const [audit, members] = await Promise.all([apiFetch(`/projects/${projectId}/audit`), apiFetch(`/projects/${projectId}/members`)]);
    if (!audit.ok || !members.ok) {
      console.error(`Inbox: GET /projects/:id/audit returned ${audit.status}, members ${members.status}.`);
      return null;
    }
    const names = Object.fromEntries(parseMembers(await members.json()).map(member => [member.userId, member.name]));
    return { entries: parseAuditTrail(await audit.json()), names };
  } catch (error) {
    console.error("Inbox: reading a project's audit trail failed", error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

/**
 * Loads the audit trails of the user's active projects for the inbox (US-50) from existing
 * endpoints. `names` maps every readable project's members to their names; `unreadable` names
 * the projects whose trail couldn't be read.
 */
export const loadInboxTrails = cache(async (path: string): Promise<{
  trails: { project: Project; entries: AuditEntry[] }[]; names: Record<string, string>; unreadable: Project[]; projects: number;
}> => {
  const response = await apiFetch("/projects");
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!response.ok) throw new Error(`List projects returned ${response.status}.`);
  const projects = parseProjects(await response.json()).filter(project => project.archivedAt === null);
  const read = await Promise.all(projects.map(project => trailOf(project.id)));
  return {
    trails: projects.flatMap((project, index) => read[index] ? [{ project, entries: read[index].entries }] : []),
    names: Object.assign({}, ...read.map(trail => trail?.names ?? {})),
    unreadable: projects.filter((_, index) => read[index] === null),
    projects: projects.length,
  };
});
