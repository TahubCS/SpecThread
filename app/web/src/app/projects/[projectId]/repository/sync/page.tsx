import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getRepositorySync } from "@/lib/github-data";
import { getTimeZone } from "@/lib/preference-data";
import { requireProject } from "@/lib/project-data";
import { formatDateTime } from "@/lib/projects";
import { REPOSITORY_SYNC_MAX, syncEventText, type RepositorySyncEvent } from "@/lib/repository-sync";

export const metadata: Metadata = { title: "Repository sync" };

const KIND_TEXT: Record<RepositorySyncEvent["kind"], string> = {
  delivery: "From GitHub", refresh: "Refresh", verification_refresh: "Verification",
};

/**
 * How the project's evidence is kept in step with GitHub (ADR-102): when GitHub last sent a change
 * about the connected repository, how many background refreshes failed in the last day, and every
 * delivery and refresh of the last 14 days, newest first, with why a refresh failed. Every member
 * reads it; nothing here changes anything.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/repository/sync">) {
  const { projectId } = await params;
  const [project, sync, timeZone] = await Promise.all([requireProject(projectId), getRepositorySync(projectId), getTimeZone()]);
  const base = `/projects/${project.id}`;
  const when = (value: string) => <time dateTime={value}>{formatDateTime(value, timeZone)}</time>;

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Repository sync</h1>
      </header>
      <p className="requirement-meta">
        GitHub tells SpecThread when linked issues, pull requests, checks, releases, and verification runs change, and
        SpecThread refreshes the requirements that link them. This page shows the last 14 days of that, newest first.
      </p>
      {!sync.repository ? (
        <p className="empty">
          No GitHub repository is connected to this project. <Link href={`${base}/settings/repository`}>Connect a repository</Link> to
          keep its evidence in step with GitHub.
        </p>
      ) : (
        <>
          <p role="status">
            {sync.lastDeliveryAt
              ? <>Last heard from GitHub about {sync.repository} on {when(sync.lastDeliveryAt)}.</>
              : <>SpecThread hasn&apos;t heard from GitHub about {sync.repository} in the last 14 days. Evidence still updates when someone
                presses Refresh on a requirement.</>}
          </p>
          {sync.failuresLast24Hours > 0 && (
            <p className="notice notice-error" role="status">
              {sync.failuresLast24Hours === 1 ? "1 refresh" : `${sync.failuresLast24Hours} refreshes`} failed in the last 24 hours. The reasons are
              listed below; a failed refresh is tried again with the next change from GitHub, or when someone presses Refresh.
            </p>
          )}
        </>
      )}
      {sync.events.length === 0 ? (
        sync.repository && <p className="empty">Nothing has been recorded in the last 14 days.</p>
      ) : (
        <ol className="audit-list" aria-label="Sync activity">
          {sync.events.map(event => (
            <li key={event.id}>
              <span className={`badge${event.result === "failed" ? " is-failed" : ""}`}>{KIND_TEXT[event.kind]}</span>
              <div className="audit-body">
                <p className="audit-text">
                  {event.requirementId && (
                    <><Link href={`${base}/requirements/${event.requirementId}`}>{event.requirementTitle ?? "A requirement"}</Link>{": "}</>
                  )}
                  {syncEventText(event)}
                </p>
                <p className="audit-meta">{when(event.occurredAt)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {sync.more && <p className="muted audit-note">Showing the newest {REPOSITORY_SYNC_MAX} records.</p>}
    </article>
  );
}
