import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ProjectSettings } from "@/components/project-settings";
import { getProjectRepository } from "@/lib/github-data";
import { getVerificationSettings, requireProject } from "@/lib/project-data";
import { canManageProject } from "@/lib/projects";

export const metadata: Metadata = { title: "Settings" };

/**
 * Lets the team's Owner or an Admin rename or archive the project. Other members and archived projects see why they cannot.
 * Links to the repository, verification, and the team's Members page, where members and invitations are managed.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/settings">) {
  const { projectId } = await params;
  const [project, repository, verification] = await Promise.all([
    requireProject(projectId), getProjectRepository(projectId), getVerificationSettings(projectId),
  ]);

  return (
    <section className="project-page is-narrow" aria-labelledby="page-title">
      <header className="project-page-heading">
        <h1 id="page-title">Settings</h1>
      </header>
      <Link className="settings-link" href={`/projects/${project.id}/settings/repository`}>
        <span>
          <strong>GitHub repository</strong>
          <span>{repository ? repository.fullName : "Not connected"}</span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
      <Link className="settings-link" href={`/projects/${project.id}/settings/verification`}>
        <span>
          <strong>Verification</strong>
          <span>{verification?.configured ? `${verification.workflow} on ${verification.branch}` : "Not set up"}</span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
      {/* Membership belongs to the team, not the project (ADR-031, ADR-040). */}
      <Link className="settings-link" href={`/teams/${project.teamId}/members`}>
        <span>
          <strong>Members and invitations</strong>
          <span>Managed on {project.teamName}</span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
      <Link className="settings-link" href={`/projects/${project.id}/settings/audit`}>
        <span>
          <strong>Settings history</strong>
          <span>Project name, archive, and repository changes</span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
      {project.archivedAt
        ? <p className="notice">This project is archived and can no longer be changed.</p>
        : canManageProject(project)
          ? <ProjectSettings projectId={project.id} name={project.name} />
          : <p className="notice">Only the team Owner or an Admin can rename or archive this project.</p>}
    </section>
  );
}
