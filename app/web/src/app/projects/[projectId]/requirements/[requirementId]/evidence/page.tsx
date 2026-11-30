import type { Metadata } from "next";
import { getTimeZone } from "@/lib/preference-data";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import {
  ArrowLeft, CircleCheck, CircleDashed, CircleDot, CircleX, FilePen, FilePlus2, FlaskConical, GitBranch, GitCommitHorizontal,
  GitPullRequest, Link2, ListChecks, MessageSquare, Rocket, Scale, Tag, type LucideIcon,
} from "lucide-react";
import { EvidenceStatus } from "@/components/evidence-status";
import { Glossary } from "@/components/glossary";
import {
  listComments, listCriteriaVersions, listEvidence, listEvidenceHistory, listFollowUps, listMembers, listReleases, listRequirementEvents,
  listReviews, listVerificationRuns, requireProject, requireRequirement,
} from "@/lib/project-data";
import { formatDateTime } from "@/lib/projects";
import { buildThread, runningChecks, unfinishedRuns, type ThreadEvent } from "@/lib/thread";
import { VERIFICATION_RUNS_MAX } from "@/lib/verification";

export const metadata: Metadata = { title: "Evidence thread" };

const external = { target: "_blank", rel: "noreferrer" } as const;

// The thread's secondary sources: when one can't be read, for any reason, it reads as null and the
// rest of the thread still shows, with a notice naming what is missing.
function optional<T>(read: Promise<T | null>): Promise<T | null> {
  return read.catch((error: unknown) => { unstable_rethrow(error); return null; });
}

function resultIcon(event: ThreadEvent): LucideIcon {
  return event.result === "passed" ? CircleCheck : event.result === "failed" ? CircleX : CircleDashed;
}

function iconFor(event: ThreadEvent): LucideIcon {
  switch (event.kind) {
    case "requirement": return FilePlus2;
    case "change": return FilePen;
    case "criteria": return ListChecks;
    case "link": return Link2;
    case "issue": return CircleDot;
    case "pull_request": return GitPullRequest;
    case "commit": return GitCommitHorizontal;
    case "release": return Tag;
    case "deployment": return Rocket;
    case "follow_up": return GitBranch;
    case "comment": return MessageSquare;
    case "decision": return Scale;
    // A requested run has a flask; a finished one shows its result as a check does.
    case "verification": return event.source === "specthread" ? FlaskConical : resultIcon(event);
    case "check": return resultIcon(event);
  }
}

/**
 * One chronological thread for a requirement (US-16): its acceptance criteria at the top, then
 * everything that happened to it, oldest first and newest last, each with what happened, who did
 * it, and when (US-16, US-47). It reads the requirement's changes, criteria versions, evidence and
 * follow-up links and their changes, what GitHub reported for the linked work, the releases
 * recorded for the project, verification runs, comment changes (not their text), and review
 * decisions, so a reviewer doesn't have to search several systems. A source that can't be read is
 * named in a notice and the rest still shows. It is read-only; changes are made on the requirement page.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/requirements/[requirementId]/evidence">) {
  const timeZone = await getTimeZone();
  const { projectId, requirementId } = await params;
  const [project, requirement, members, evidence, history, reviews, versions, changes, releases, runs, followUps, comments] = await Promise.all([
    requireProject(projectId), requireRequirement(projectId, requirementId), listMembers(projectId), listEvidence(requirementId),
    optional(listEvidenceHistory(requirementId)), listReviews(requirementId), optional(listCriteriaVersions(requirementId)),
    optional(listRequirementEvents(requirementId)), optional(listReleases(projectId)), optional(listVerificationRuns(requirementId)),
    optional(listFollowUps(requirementId)), optional(listComments(requirementId)),
  ]);
  const people = Object.fromEntries(members.map(member => [member.userId, member.name]));
  const nameOf = (userId: string) => people[userId] ?? "a former member";
  const detail = `/projects/${project.id}/requirements/${requirement.id}`;
  const thread = buildThread({
    requirement, versions, evidence, history, reviews, changes, releases, runs, followUps: followUps?.history ?? [], comments: comments?.history ?? null, nameOf,
  });
  const running = runningChecks(evidence);
  const pendingRuns = unfinishedRuns(runs);
  // Each source that couldn't be read, in the words a reviewer would look for.
  const unreadable = [
    history === null && "changes to the evidence links",
    versions === null && "acceptance criteria versions",
    changes === null && "changes to the requirement",
    releases === null && "recorded releases",
    runs === null && "verification runs",
    followUps === null && "follow-up links",
    comments === null && "comments",
  ].filter((part): part is string => part !== false);

  return (
    <article className="project-page is-form" aria-labelledby="page-title">
      <Link className="back-link" href={detail}><ArrowLeft size={15} aria-hidden="true" /> {requirement.title}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Evidence thread</h1>
        {requirement.archivedAt && <span className="badge">Archived</span>}
      </header>
      <p className="requirement-meta">
        {requirement.title}
        {requirement.criteriaVersion !== null && <> · Acceptance criteria version {requirement.criteriaVersion}</>}
      </p>
      <Glossary />
      <section className="requirement-section" aria-labelledby="criteria-heading">
        <h2 id="criteria-heading">Acceptance criteria</h2>
        {requirement.acceptanceCriteria.length === 0
          ? <p className="muted">No acceptance criteria yet.</p>
          : (
            <ol className="criteria-list" aria-label="Acceptance criteria">
              {requirement.acceptanceCriteria.map(criterion => <li key={criterion.id}>{criterion.text}</li>)}
            </ol>
          )}
        <EvidenceStatus complete={requirement.evidenceComplete} missing={requirement.evidenceMissing} />
      </section>
      <section className="requirement-section" aria-labelledby="thread-heading">
        <h2 id="thread-heading">What happened, oldest first</h2>
        {unreadable.map(part => (
          <p key={part} className="notice" role="status">
            {part.charAt(0).toUpperCase()}{part.slice(1)} can&apos;t be shown right now. Try again in a few minutes.
          </p>
        ))}
        <ol className="thread-list" aria-label="Evidence thread">
          {thread.map(event => {
            const Icon = iconFor(event);
            return (
              <li key={event.id} className={`is-${event.kind}${event.result ? ` is-${event.result}` : ""}`}>
                <Icon className="thread-icon" size={15} strokeWidth={1.75} aria-hidden="true" />
                <div className="thread-body">
                  <p className="thread-text">
                    {event.url
                      ? <a href={event.url} {...external}>{event.text}<span className="sr-only"> (opens GitHub in a new tab)</span></a>
                      : event.page ? <Link href={event.page}>{event.text}</Link> : event.text}
                  </p>
                  <p className="thread-meta">
                    {event.source === "github" ? (event.actor === "GitHub" ? "Reported by GitHub" : `By ${event.actor} on GitHub`) : `By ${event.actor}`}
                    {" · "}<time dateTime={event.at}>{formatDateTime(event.at, timeZone)}</time>
                  </p>
                  {event.detail && <p className="thread-detail">{event.detail}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        {running > 0 && (
          <p className="muted thread-note">
            {running === 1 ? "1 check is" : `${running} checks are`} still running and will appear once {running === 1 ? "it reports" : "they report"}.
          </p>
        )}
        {pendingRuns > 0 && (
          <p className="muted thread-note">
            {pendingRuns === 1 ? "1 verification run hasn't" : `${pendingRuns} verification runs haven't`} finished; the result will appear once GitHub reports it.
          </p>
        )}
        {runs !== null && runs.length >= VERIFICATION_RUNS_MAX && (
          <p className="muted thread-note">Only the newest {VERIFICATION_RUNS_MAX} verification runs are shown.</p>
        )}
        <p className="muted thread-note">
          GitHub events are those of the work linked now, as of the last read from GitHub.{" "}
          <Link href={detail}>Change links or record a decision</Link> on the requirement page.
        </p>
      </section>
    </article>
  );
}
