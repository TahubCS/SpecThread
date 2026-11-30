import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MILESTONE_STATUS_TEXT, milestoneProgress } from "@/lib/milestone-progress";
import { listMilestones, listRequirements, requireProject } from "@/lib/project-data";

export const metadata: Metadata = { title: "Milestones" };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Each milestone or sprint of a project with how far its requirements are toward sign-off
 * (US-51): how many are Evidence complete, Accepted, and waiting for a decision, and one status.
 * Each opens the requirement list, the traceability matrix, and the PDF export for it. Every
 * member reads it; milestones are set on each requirement's page.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/milestones">) {
  const { projectId } = await params;
  const [project, requirements, milestones] = await Promise.all([requireProject(projectId), listRequirements(projectId), listMilestones(projectId)]);
  const base = `/projects/${project.id}`;
  const groups = milestoneProgress(milestones, requirements);
  const filtered = (path: string, label: string) => `${base}${path}?${new URLSearchParams({ milestone: label })}`;

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Milestones</h1>
      </header>
      <p className="requirement-meta">
        A milestone is Ready for sign-off when every requirement in it is Evidence complete, and Accepted only when every one is Accepted.
      </p>
      {requirements.length === 0 ? (
        <p className="empty">This project has no requirements yet.</p>
      ) : milestones.length === 0 ? (
        <p className="empty">No requirement has a milestone yet. Set a milestone or sprint on a requirement&apos;s page to group it here.</p>
      ) : null}
      {milestones.length > 0 && (
        <ul className="milestone-list" aria-label="Milestones">
          {groups.map(group => (
            <li key={group.label ?? "none"} className={`milestone-card is-${group.status}`}>
              <div className="milestone-heading">
                <h2>{group.label ?? "No milestone"}</h2>
                <span className={`badge milestone-status is-${group.status}`}>{MILESTONE_STATUS_TEXT[group.status]}</span>
              </div>
              <p className="milestone-counts">
                {count(group.total, "requirement", "requirements")} · {group.evidenceComplete} Evidence complete · {group.accepted} Accepted
                {" · "}{group.waiting} waiting for a decision
              </p>
              {group.label !== null && (
                <p className="milestone-links">
                  <Link href={filtered("/requirements", group.label)}>Requirements</Link>
                  <Link href={filtered("/matrix", group.label)}>Traceability matrix</Link>
                  <Link href={filtered("/exports", group.label)}>Export PDF</Link>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
