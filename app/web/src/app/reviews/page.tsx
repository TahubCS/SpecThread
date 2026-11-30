import type { Metadata } from "next";
import Link from "next/link";
import { RequirementRows } from "@/components/requirement-rows";
import { getTimeZone } from "@/lib/preference-data";
import { groupQueueByProject, waitingText } from "@/lib/review-queue";
import { loadReviewQueue } from "@/lib/review-queue-data";

export const metadata: Metadata = { title: "My reviews" };

/**
 * Lists the requirements waiting for the signed-in user's decision across every project they can
 * review in (US-48): not reviewed yet, or changed since their latest decision. Those with
 * Evidence complete come first, then the longest-waiting. Each opens the requirement, where the
 * decision is recorded. A project whose requirements can't be read is named; the rest still show.
 */
export default async function Page() {
  const [{ items, reviewable, unreadable }, timeZone] = await Promise.all([loadReviewQueue("/reviews"), getTimeZone()]);
  const groups = groupQueueByProject(items);

  return (
    <section className="scaffold-page" aria-labelledby="page-title">
      <header className="scaffold-heading">
        <h1 id="page-title">My reviews</h1>
        <p>Requirements waiting for your decision: not reviewed yet, or changed since the last decision.</p>
      </header>
      {unreadable.length > 0 && (
        <p className="notice" role="status">
          {unreadable.map(project => project.name).join(", ")} can&apos;t be shown right now. Try again in a few minutes.
        </p>
      )}
      {reviewable === 0 ? (
        <p className="notice">
          You don&apos;t record decisions in any active project. Owners, Admins, Members, and Reviewers do; Observers only read.
        </p>
      ) : items.length === 0 ? (
        // With a project unread, it may hold requirements waiting, so nothing is claimed.
        unreadable.length === 0 && <p className="notice">Nothing is waiting for your decision. Every requirement&apos;s latest decision is current.</p>
      ) : (
        <>
          <p className="project-count">
            {items.length === 1 ? "1 requirement" : `${items.length} requirements`} waiting
            {groups.length > 1 && ` in ${groups.length} projects`}
            {" · "}{waitingText(items)}
          </p>
          {groups.map(group => (
            <section key={group.project.id} className="project-group" aria-labelledby={`project-${group.project.id}`}>
              <header className="project-group-heading">
                <h2 id={`project-${group.project.id}`}>
                  <Link href={`/projects/${group.project.id}`}>{group.project.name}</Link>
                </h2>
                <span className="row-meta">{group.project.teamName}</span>
              </header>
              <RequirementRows requirements={group.items.map(item => item.requirement)} label={`Waiting in ${group.project.name}`} timeZone={timeZone} />
            </section>
          ))}
        </>
      )}
    </section>
  );
}
