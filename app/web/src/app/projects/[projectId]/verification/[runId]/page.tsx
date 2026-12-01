import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTimeZone } from "@/lib/preference-data";
import { listMembers, requireProject, requireProjectVerificationRun } from "@/lib/project-data";
import { formatDateTime } from "@/lib/projects";
import { verificationRunNote, verificationRunText } from "@/lib/verification";
import styles from "../verification.module.css";

export const metadata: Metadata = { title: "Verification run" };

/** One verification run of a project (US-56, ADR-089): its requirement, outcome, timing, and logs on GitHub. */
export default async function Page({ params }: PageProps<"/projects/[projectId]/verification/[runId]">) {
  const { projectId, runId } = await params;
  const [project, members, timeZone] = await Promise.all([requireProject(projectId), listMembers(projectId), getTimeZone()]);
  const { run, requirementTitle, requirementArchived } = await requireProjectVerificationRun(project.id, runId);
  const base = `/projects/${project.id}`;
  const requester = members.find(member => member.userId === run.requestedBy)?.name ?? "A former member";
  const when = (value: string | null) => value === null ? "Not yet" : <time dateTime={value}>{formatDateTime(value, timeZone)}</time>;

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={`${base}/verification`}><ArrowLeft size={15} aria-hidden="true" /> Verification</Link>
      <header className="project-page-heading">
        <h1 id="page-title">{verificationRunText(run)}</h1>
      </header>
      {verificationRunNote(run) && <p className="notice" role="status">{verificationRunNote(run)}</p>}
      <dl className={styles.details}>
        <dt>Requirement</dt>
        <dd><Link href={`${base}/requirements/${run.requirementId}`}>{requirementTitle}</Link>{requirementArchived && " (archived)"}</dd>
        <dt>Workflow</dt>
        <dd><code>{run.workflow}</code></dd>
        <dt>Branch</dt>
        <dd><code>{run.branch}</code></dd>
        <dt>Started by</dt>
        <dd>{requester}</dd>
        <dt>Requested</dt>
        <dd>{when(run.requestedAt)}</dd>
        <dt>Started on GitHub</dt>
        <dd>{when(run.startedAt)}</dd>
        <dt>Completed</dt>
        <dd>{when(run.completedAt)}</dd>
        <dt>Last checked</dt>
        <dd>{when(run.checkedAt)}</dd>
        <dt>Logs</dt>
        <dd>{run.url ? <a href={run.url} rel="noreferrer">Open the run on GitHub</a> : "GitHub hasn't listed this run."}</dd>
      </dl>
      <p className="requirement-meta">A passed check shows the scenario ran green on this branch; a person still decides whether the requirement is accepted.</p>
    </article>
  );
}
