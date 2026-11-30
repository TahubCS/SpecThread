import type { Metadata } from "next";
import { getTimeZone } from "@/lib/preference-data";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EvidenceHistory } from "@/components/evidence-panel";
import { FollowUpHistory } from "@/components/requirement-follow-ups";
import { commentEventText } from "@/lib/comments";
import { requirementEventText } from "@/lib/requirement-events";
import {
  listComments, listCriteriaVersions, listEvidenceHistory, listFollowUps, listMembers, listRequirementEvents, listReviews, requireProject,
  requireRequirement,
} from "@/lib/project-data";
import { formatDate, formatDateTime } from "@/lib/projects";
import { decisionText } from "@/lib/reviews";

export const metadata: Metadata = { title: "Requirement history" };

/**
 * Shows how a requirement changed: every change to the requirement itself with who made it and
 * when (ADR-065), every version of its acceptance criteria with who saved it,
 * when, and the decisions made against it (ADR-051), every follow-up link added or removed
 * (ADR-052), every evidence link added or removed (ADR-054), and every comment posted, edited, or
 * deleted (ADR-059). Earlier versions open read-only.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/requirements/[requirementId]/history">) {
  const timeZone = await getTimeZone();
  const { projectId, requirementId } = await params;
  const [project, requirement, versions, followUps, reviews, members, evidenceHistory, comments, changes] = await Promise.all([
    requireProject(projectId), requireRequirement(projectId, requirementId), listCriteriaVersions(requirementId),
    listFollowUps(requirementId), listReviews(requirementId), listMembers(projectId), listEvidenceHistory(requirementId),
    listComments(requirementId), listRequirementEvents(requirementId),
  ]);
  const people = Object.fromEntries(members.map(member => [member.userId, member.name]));
  const nameOf = (userId: string) => people[userId] ?? "a former member";
  const detail = `/projects/${project.id}/requirements/${requirement.id}`;

  return (
    <article className="project-page is-form" aria-labelledby="page-title">
      <Link className="back-link" href={detail}><ArrowLeft size={15} aria-hidden="true" /> {requirement.title}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Requirement history</h1>
      </header>
      <section className="requirement-section" aria-labelledby="changes-heading">
        <h2 id="changes-heading">Requirement changes</h2>
        {changes === null
          ? <p className="notice" role="status">Requirement changes can&apos;t be shown right now. Try again in a few minutes.</p>
          : changes.length === 0
          ? <p className="muted">No changes have been recorded.</p>
          : (
            <div className="review-history">
              <ol className="follow-up-history" aria-label="Requirement changes">
                {changes.map(change => (
                  <li key={change.id}>
                    <span>{requirementEventText(change)}</span>{" "}
                    <span className="muted">
                      by {nameOf(change.actor)} on <time dateTime={change.occurredAt}>{formatDateTime(change.occurredAt, timeZone)}</time>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
      </section>
      <section className="requirement-section" aria-labelledby="versions-heading">
        <h2 id="versions-heading">Acceptance criteria versions</h2>
        {versions === null
          ? <p className="notice" role="status">Criteria versions can&apos;t be shown right now. Try again in a few minutes.</p>
          : versions.length === 0
          ? <p className="muted">No criteria versions have been recorded yet.</p>
          : (
            <ol className="history-list" aria-label="Acceptance criteria versions">
              {versions.map(version => {
                const decisions = reviews.filter(review => review.criteriaVersion === version.number);
                return (
                  <li key={version.number}>
                    <p>
                      <Link href={`${detail}/criteria/${version.number}`}>Version {version.number}</Link>
                      {version.number === requirement.criteriaVersion && <span className="badge">Current</span>}
                      <span className="muted">
                        {" "}{version.criteria.length === 1 ? "1 criterion" : `${version.criteria.length} criteria`}, saved by {nameOf(version.createdBy)} on{" "}
                        <time dateTime={version.createdAt}>{formatDate(version.createdAt, timeZone)}</time>
                      </span>
                    </p>
                    {decisions.length > 0 && (
                      <ul className="history-decisions" aria-label={`Decisions on version ${version.number}`}>
                        {decisions.map(review => (
                          <li key={review.id}>
                            {decisionText[review.decision]} by {nameOf(review.decidedBy)} on{" "}
                            <time dateTime={review.decidedAt}>{formatDate(review.decidedAt, timeZone)}</time>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
      </section>
      <section className="requirement-section" aria-labelledby="evidence-history-heading">
        <h2 id="evidence-history-heading">Evidence links</h2>
        {evidenceHistory === null
          ? <p className="notice" role="status">Evidence link changes can&apos;t be shown right now. Try again in a few minutes.</p>
          : evidenceHistory.length === 0
          ? <p className="muted">No evidence links have been added or removed.</p>
          : <div className="review-history"><EvidenceHistory history={evidenceHistory} people={people} /></div>}
      </section>
      <section className="requirement-section" aria-labelledby="follow-up-history-heading">
        <h2 id="follow-up-history-heading">Follow-up links</h2>
        {followUps.history.length === 0
          ? <p className="muted">No follow-up links have been added or removed.</p>
          : <div className="review-history"><FollowUpHistory requirementId={requirement.id} history={followUps.history} people={people} /></div>}
      </section>
      <section className="requirement-section" aria-labelledby="comment-history-heading">
        <h2 id="comment-history-heading">Comments</h2>
        {comments === null
          ? <p className="notice" role="status">Comment changes can&apos;t be shown right now. Try again in a few minutes.</p>
          : comments.history.length === 0
          ? <p className="muted">No comments have been posted.</p>
          : (
            <div className="review-history">
              <ol className="follow-up-history" aria-label="Comment changes">
                {comments.history.map(event => (
                  <li key={event.id}>
                    <span>{commentEventText(event, userId => people[userId] ?? "A former member")}</span>{" "}
                    <span className="muted">on <time dateTime={event.occurredAt}>{formatDateTime(event.occurredAt, timeZone)}</time></span>
                  </li>
                ))}
              </ol>
            </div>
          )}
      </section>
    </article>
  );
}
