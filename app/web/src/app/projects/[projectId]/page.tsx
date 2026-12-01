import Link from "next/link";
import { getTimeZone } from "@/lib/preference-data";
import { Box } from "lucide-react";
import { RequirementRows } from "@/components/requirement-rows";
import { getProjectRepository } from "@/lib/github-data";
import { listMembers, listRequirements, requireProject } from "@/lib/project-data";
import { EVIDENCE_FILTER_TEXT, evidenceSummary, formatDate } from "@/lib/projects";

/**
 * Shows a project's evidence status counts (US-18), each opening the matching requirements, and
 * its most recently changed requirements, beside its details.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]">) {
  const timeZone = await getTimeZone();
  const { projectId } = await params;
  const [project, requirements, members, repository] = await Promise.all([
    requireProject(projectId), listRequirements(projectId), listMembers(projectId), getProjectRepository(projectId),
  ]);
  const creator = members.find(member => member.userId === project.ownerUserId);
  const recent = [...requirements].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 5);

  return (
    <div className="project-overview">
      <div className="project-main">
        <header className="project-hero">
          <span className="project-icon" aria-hidden="true"><Box size={20} strokeWidth={1.75} /></span>
          <h1>{project.name}</h1>
        </header>
        {project.archivedAt && (
          <p className="notice">This project was archived on {formatDate(project.archivedAt, timeZone)}. It can be read but not changed.</p>
        )}
        {requirements.length > 0 && (
          <section className="project-section" aria-labelledby="evidence-summary-heading">
            <div className="project-section-heading">
              <h2 id="evidence-summary-heading">Evidence status</h2>
              <span className="section-links">
                <Link href={`/projects/${project.id}/milestones`}>Milestones</Link>
                <Link href={`/projects/${project.id}/reviews`}>Reviews</Link>
                <Link href={`/projects/${project.id}/matrix`}>Traceability matrix</Link>
              </span>
            </div>
            <ul className="evidence-summary" aria-labelledby="evidence-summary-heading">
              {evidenceSummary(requirements).map(({ filter, count }) => (
                <li key={filter} className={filter === "complete" ? "is-complete" : filter === "shared" ? "is-shared" : undefined}>
                  <Link href={`/projects/${project.id}/requirements?evidence=${filter}`}>
                    <strong>{count}</strong> <span>{EVIDENCE_FILTER_TEXT[filter]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="project-section" aria-labelledby="recent-requirements">
          <div className="project-section-heading">
            <h2 id="recent-requirements">Recent requirements</h2>
            {requirements.length > 0 && <Link href={`/projects/${project.id}/requirements`}>View all {requirements.length}</Link>}
          </div>
          {recent.length === 0
            ? <p className="empty">This project has no requirements yet.</p>
            : <RequirementRows requirements={recent} label="Recent requirements" timeZone={timeZone} />}
        </section>
      </div>
      <aside className="project-side" aria-label="Project details">
        <section className="side-card" aria-labelledby="properties-heading">
          <h2 id="properties-heading">Properties</h2>
          <dl>
            <dt>Status</dt>
            <dd><span className={`status-dot${project.archivedAt ? "" : " is-active"}`} aria-hidden="true" />{project.archivedAt ? "Archived" : "Active"}</dd>
            <dt>Team</dt>
            <dd><Link href={`/teams/${project.teamId}`}>{project.teamName}</Link></dd>
            <dt>Repository</dt>
            <dd><Link href={`/projects/${project.id}/settings/repository`}>{repository ? repository.fullName : "Not connected"}</Link></dd>
            <dt>Requirements</dt>
            <dd><Link href={`/projects/${project.id}/requirements`}>{requirements.length}</Link></dd>
            <dt>Created</dt>
            <dd><time dateTime={project.createdAt}>{formatDate(project.createdAt, timeZone)}</time></dd>
          </dl>
        </section>
        <section className="side-card" aria-labelledby="activity-heading">
          <h2 id="activity-heading">Activity</h2>
          <p className="side-activity"><Link href={`/projects/${project.id}/audit`}>Audit trail</Link></p>
          <p className="side-activity"><Link href={`/projects/${project.id}/insights`}>Insights</Link></p>
          <p className="side-activity"><Link href={`/projects/${project.id}/verification`}>Verification runs</Link></p>
          {repository && <p className="side-activity"><Link href={`/projects/${project.id}/repository/unlinked`}>Unlinked GitHub activity</Link></p>}
          {repository && <p className="side-activity"><Link href={`/projects/${project.id}/repository/sync`}>Repository sync</Link></p>}
          <p className="side-activity">
            {creator ? `${creator.name} created the project` : "Project created"} · <time dateTime={project.createdAt}>{formatDate(project.createdAt, timeZone)}</time>
          </p>
        </section>
      </aside>
    </div>
  );
}
