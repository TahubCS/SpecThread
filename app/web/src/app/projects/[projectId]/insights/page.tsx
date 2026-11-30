import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { daysText, percent, projectInsights } from "@/lib/insights";
import { getTimeZone } from "@/lib/preference-data";
import { listRequirements, requireProject } from "@/lib/project-data";
import { formatDate } from "@/lib/projects";
import styles from "./insights.module.css";

export const metadata: Metadata = { title: "Project insights" };

/**
 * A project's pace (US-58, ADR-090): how far its active requirements are toward sign-off, how
 * long current decisions took and waiting ones have waited, and how many requirements were
 * created in each of the last 8 weeks. Computed from the requirement list; every member reads it.
 */
export default async function Page({ params }: PageProps<"/projects/[projectId]/insights">) {
  const { projectId } = await params;
  const [project, requirements, timeZone] = await Promise.all([requireProject(projectId), listRequirements(projectId), getTimeZone()]);
  const base = `/projects/${project.id}`;
  const insights = projectInsights(requirements, new Date(), timeZone);

  return (
    <article className="project-page" aria-labelledby="page-title">
      <Link className="back-link" href={base}><ArrowLeft size={15} aria-hidden="true" /> {project.name}</Link>
      <header className="project-page-heading">
        <h1 id="page-title">Insights</h1>
      </header>
      <p className="requirement-meta">How far this project&apos;s active requirements are toward sign-off, and its pace.</p>
      {insights.active === 0 ? (
        <p className="empty">This project has no requirements yet.</p>
      ) : (
        <>
          <ul className={styles.tiles} aria-label="Progress toward sign-off">
            <li><strong>{insights.active}</strong> Active requirements</li>
            <li><strong>{percent(insights.evidenceComplete, insights.active)}</strong> Evidence complete ({insights.evidenceComplete})</li>
            <li><strong>{percent(insights.accepted, insights.active)}</strong> Accepted ({insights.accepted})</li>
          </ul>
          <section className={styles.section} aria-labelledby="review-times">
            <h2 id="review-times">Review times</h2>
            <p>
              {insights.daysToDecision === null
                ? "No requirement has a current decision yet."
                : `Current decisions came a median of ${daysText(insights.daysToDecision)} after the requirement was created (${insights.decided} ${insights.decided === 1 ? "requirement" : "requirements"}).`}
            </p>
            <p>
              {insights.waiting === 0 || insights.medianWaitingDays === null || insights.longestWaiting === null
                ? "Nothing is waiting for a decision."
                : <>
                    {insights.waiting} waiting for a decision, a median of {daysText(insights.medianWaitingDays)} since their last change. Longest:{" "}
                    <Link href={`${base}/requirements/${insights.longestWaiting.id}`}>{insights.longestWaiting.title}</Link>,{" "}
                    {daysText(insights.longestWaiting.days)}. <Link href={`${base}/reviews`}>See what&apos;s waiting</Link>
                  </>}
            </p>
          </section>
          <section className={styles.section} aria-labelledby="weekly">
            <h2 id="weekly">New requirements</h2>
            <table className={styles.weeks}>
              <caption>Active requirements created each week, Monday to Sunday</caption>
              <thead><tr><th scope="col">Week of</th><th scope="col">Created</th></tr></thead>
              <tbody>
                {insights.weeks.map(week => (
                  <tr key={week.start}>
                    <th scope="row"><time dateTime={week.start}>{formatDate(`${week.start}T12:00:00Z`)}</time></th>
                    <td>{week.created}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </article>
  );
}
