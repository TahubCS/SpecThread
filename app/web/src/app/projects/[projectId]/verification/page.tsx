import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTimeZone } from "@/lib/preference-data";
import { getVerificationSettings, listMembers, listProjectVerificationRuns, requireProject } from "@/lib/project-data";
import { formatDateTime } from "@/lib/projects";
import { PROJECT_VERIFICATION_RUNS_MAX, verificationRunCounts, verificationRunText } from "@/lib/verification";
import styles from "./verification.module.css";

export const metadata: Metadata = { title: "Verification" };

/**
 * A project's predefined verification and its newest runs across all requirements (US-56,
 * ADR-089), counted by outcome. Each run opens its own page. Every member reads it; runs are
 * started from a requirement's page (ADR-070).
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/verification">) {
  const { projectId } = await params;
  const [project, settings, listing, members, timeZone] = await Promise.all([
    requireProject(projectId), getVerificationSettings(projectId), listProjectVerificationRuns(projectId), listMembers(projectId), getTimeZone(),
  ]);
  const base = `/projects/${project.id}`;
  const names = new Map(members.map(member => [member.userId, member.name]));
  const runs = listing?.runs ?? [];
  const counts = verificationRunCounts(runs.map(entry => entry.run));

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Verification</h1>
      </header>
      <p className="requirement-meta">
        Runs of this project&apos;s predefined Playwright verification, started from each requirement&apos;s page.
      </p>
      {settings?.configured ? (
        <p className={styles.setup}>
          Runs <code>{settings.workflow}</code> on <code>{settings.branch}</code>.
          {!settings.current && " It was set up for a repository that is no longer connected, so new runs can't start."}{" "}
          <Link href={`${base}/settings/verification`}>Verification settings</Link>
        </p>
      ) : (
        <p className={styles.setup}>
          No verification is set up for this project. <Link href={`${base}/settings/verification`}>Set one up</Link> to run it from a requirement.
        </p>
      )}
      {listing === null ? (
        <p className="notice">Verification runs can&apos;t be shown by this version of the API.</p>
      ) : runs.length === 0 ? (
        <p className="empty">No verification has been run in this project yet.</p>
      ) : (
        <>
          <ul className={styles.counts} aria-label="Runs by outcome">
            <li><strong>{counts.passed}</strong> Check passed</li>
            <li><strong>{counts.failed}</strong> Check failed</li>
            <li><strong>{counts.unfinished}</strong> Requested or running</li>
            <li><strong>{counts.other}</strong> Other outcomes</li>
          </ul>
          <ul className={styles.runs} aria-label="Verification runs">
            {runs.map(({ run, requirementTitle, requirementArchived }) => (
              <li key={run.id}>
                <Link href={`${base}/verification/${run.id}`}>{requirementTitle}{requirementArchived && " (archived)"}</Link>
                <span className={run.result === "passed" ? styles.passed : run.result === "failed" ? styles.failed : undefined}>
                  {verificationRunText(run)}
                </span>
                <p className={styles.meta}>
                  {run.branch} · {names.get(run.requestedBy) ?? "A former member"} ·{" "}
                  <time dateTime={run.requestedAt}>{formatDateTime(run.requestedAt, timeZone)}</time>
                </p>
              </li>
            ))}
          </ul>
          {listing.more && <p className="requirement-meta">Only the {PROJECT_VERIFICATION_RUNS_MAX} newest runs are shown.</p>}
        </>
      )}
    </article>
  );
}
