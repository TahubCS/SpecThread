import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTimeZone } from "@/lib/preference-data";
import { listProjectEvents, requireProject } from "@/lib/project-data";
import { projectEventText } from "@/lib/project-events";
import { formatDateTime } from "@/lib/projects";

export const metadata: Metadata = { title: "Settings history" };

export default async function Page({ params }: PageProps<"/projects/[projectId]/settings/audit">) {
  const { projectId } = await params;
  const [project, timeZone] = await Promise.all([requireProject(projectId), getTimeZone()]);
  const entries = await listProjectEvents(project.id);

  return (
    <article className="project-page is-form" aria-labelledby="page-title">
      <Link className="back-link" href={`/projects/${project.id}/settings`}><ArrowLeft size={15} aria-hidden="true" /> Settings</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Settings history</h1>
      </header>
      <p className="requirement-meta">See who changed the project name, archive status, or GitHub repository, and when.</p>
      <section className="requirement-section" aria-labelledby="history-heading">
        <h2 id="history-heading">Newest first</h2>
        {entries === null
          ? <p className="notice" role="status">Settings history can&apos;t be shown right now. Try again in a few minutes.</p>
          : entries.length === 0
            ? <p className="muted">No settings changes have been recorded for this project yet.</p>
            : (
              <ol className="audit-list" aria-label="Settings history">
                {entries.map(entry => (
                  <li key={entry.id}>
                    <div className="audit-body">
                      <p className="audit-text">{projectEventText(entry)}</p>
                      <p className="audit-meta">
                        By {entry.projectChange.actorName} · <time dateTime={entry.occurredAt}>{formatDateTime(entry.occurredAt, timeZone)}</time>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
      </section>
    </article>
  );
}
