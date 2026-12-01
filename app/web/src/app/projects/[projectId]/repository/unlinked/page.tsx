import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CircleDot, GitPullRequest } from "lucide-react";
import { UnlinkedLinkForm } from "@/components/unlinked-link-form";
import styles from "@/components/unlinked.module.css";
import { getProjectRepository, listUnlinkedActivity } from "@/lib/github-data";
import { getTimeZone } from "@/lib/preference-data";
import { listRequirements, requireProject } from "@/lib/project-data";
import { formatDate } from "@/lib/projects";
import { canEdit } from "@/lib/team-types";
import { itemLabel, linkTargets, unlinkedSummary } from "@/lib/unlinked";

export const metadata: Metadata = { title: "Unlinked activity" };

const STATE_TEXT = { open: "Open", closed: "Closed", merged: "Merged" } as const;

/**
 * Lists the connected repository's most recently updated issues and pull requests that no active
 * requirement links (US-54, ADR-087), so work outside the requirements is noticed. A member who
 * edits requirements links each one to an active requirement here; everyone else reads.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/repository/unlinked">) {
  const { projectId } = await params;
  const [project, repository, timeZone] = await Promise.all([requireProject(projectId), getProjectRepository(projectId), getTimeZone()]);
  const base = `/projects/${project.id}`;
  const [listing, requirements] = repository
    ? await Promise.all([listUnlinkedActivity(project.id), listRequirements(project.id)])
    : [null, []];
  const targets = linkTargets(requirements);
  const linking = canEdit(project.teamRole) && project.archivedAt === null && targets.length > 0;

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Unlinked activity</h1>
      </header>
      <p className="requirement-meta">
        Recently updated issues and pull requests that no active requirement links yet, newest first.
      </p>
      {!repository ? (
        <p className="empty">
          No GitHub repository is connected to this project. <Link href={`${base}/settings/repository`}>Connect a repository</Link> to see its activity.
        </p>
      ) : listing?.status === "not-configured" ? (
        <p className="notice">GitHub is not set up for this SpecThread deployment yet.</p>
      ) : listing?.status === "unavailable" ? (
        <p className="notice notice-error" role="status">
          {listing.detail ?? `${repository.fullName} could not be read from GitHub right now.`}{" "}
          <Link href={`${base}/repository/unlinked`}>Try again</Link>
        </p>
      ) : listing?.status === "ok" && (
        <>
          <p className={styles.summary} role="status">{unlinkedSummary(listing.activity)} In {listing.activity.repository}.</p>
          {!linking && listing.activity.items.length > 0 && (
            <p className="notice">
              {project.archivedAt !== null ? "This project is archived, so nothing can be linked."
                : !canEdit(project.teamRole) ? "Your role can read this list but not link items. Owners, Admins, and Members link them."
                : "Add a requirement to link these to."}
            </p>
          )}
          {listing.activity.items.length > 0 && (
            <ul className={styles.list} aria-label="Unlinked issues and pull requests">
              {listing.activity.items.map(item => {
                const Icon = item.kind === "pull_request" ? GitPullRequest : CircleDot;
                const label = itemLabel(item);
                return (
                  <li key={item.number} className={styles.item}>
                    <div>
                      <p className={styles.title}>
                        <Icon size={14} aria-hidden="true" /><a href={item.url} rel="noreferrer">{label}: {item.title}</a>
                      </p>
                      <p className={styles.meta}>
                        {STATE_TEXT[item.state]}
                        {item.author && <> · {item.author}</>}
                        {item.updatedAt && <> · updated <time dateTime={item.updatedAt}>{formatDate(item.updatedAt, timeZone)}</time></>}
                      </p>
                    </div>
                    {linking && (
                      <UnlinkedLinkForm projectId={project.id} number={item.number} label={label}
                        requirements={targets.map(({ id, title }) => ({ id, title }))} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </article>
  );
}
