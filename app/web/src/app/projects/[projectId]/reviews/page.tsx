import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { listRequirements, requireProject } from "@/lib/project-data";
import { WAITING_REASON_TEXT, canReviewIn, decisionCounts, waitingIn, waitingText } from "@/lib/review-queue";
import { decisionText } from "@/lib/reviews";
import styles from "./reviews.module.css";

export const metadata: Metadata = { title: "Project reviews" };

/**
 * One project's review state (US-55): its active requirements counted by current decision, and
 * those waiting for one (not reviewed, criteria changed, or changed since the decision), Evidence
 * complete first and then the longest-waiting. Every member reads it; decisions are recorded on
 * each requirement's page.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/reviews">) {
  const { projectId } = await params;
  const [project, requirements] = await Promise.all([requireProject(projectId), listRequirements(projectId)]);
  const base = `/projects/${project.id}`;
  const active = requirements.filter(requirement => requirement.archivedAt === null);
  const waiting = waitingIn(active);
  const counts = decisionCounts(active);

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Reviews</h1>
      </header>
      <p className="requirement-meta">
        Where each active requirement&apos;s review stands, and which ones are waiting for a person to decide.
      </p>
      {!canReviewIn(project) && (
        <p className="notice">
          {project.archivedAt !== null
            ? "This project is archived, so no decisions can be recorded."
            : "Your role can read reviews but not record decisions. Owners, Admins, Members, and Reviewers do."}
        </p>
      )}
      {active.length === 0 ? (
        <p className="empty">This project has no requirements yet.</p>
      ) : (
        <>
          <ul className={styles.counts} aria-label="Requirements by review decision">
            <li><strong>{counts.waiting}</strong> Waiting for a decision</li>
            {(["accepted", "more_evidence", "rejected"] as const).map(decision => (
              <li key={decision}><strong>{counts[decision]}</strong> {decisionText[decision]}</li>
            ))}
          </ul>
          <section aria-labelledby="waiting-heading">
            <h2 id="waiting-heading">Waiting for a decision</h2>
            {waiting.length === 0 ? (
              <p className="empty">Nothing is waiting. Every active requirement&apos;s latest decision is current.</p>
            ) : (
              <>
                <p className="project-count">{waitingText(waiting)}</p>
                <ul className={styles.waiting} aria-label="Requirements waiting for a decision">
                  {waiting.map(({ requirement, reason }) => (
                    <li key={requirement.id}>
                      <Link href={`${base}/requirements/${requirement.id}`}>{requirement.title}</Link>
                      <p className={styles.reason}>
                        {WAITING_REASON_TEXT[reason]} · {requirement.evidenceComplete ? "Evidence complete" : "Evidence incomplete"}
                        {requirement.milestone && <> · {requirement.milestone}</>}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </article>
  );
}
