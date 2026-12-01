import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Plus } from "lucide-react";
import { RequirementRows } from "@/components/requirement-rows";
import { firstFew, openSetupSteps } from "@/lib/dashboard";
import { setupFactsOf } from "@/lib/getting-started";
import { loadSetup } from "@/lib/getting-started-data";
import { buildInbox } from "@/lib/inbox";
import { loadInboxTrails } from "@/lib/inbox-data";
import { getTimeZone } from "@/lib/preference-data";
import { formatDateTime } from "@/lib/projects";
import { auditAreaText, auditEntryLink, auditEntryText } from "@/lib/requirement-events";
import { waitingText } from "@/lib/review-queue";
import { loadReviewQueue } from "@/lib/review-queue-data";
import { requireTeamSession } from "@/lib/teams";

export const metadata: Metadata = { title: "Dashboard" };

/** Reads one section's data; a failure is logged by its kind and shown on that section only. */
async function section<T>(name: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    console.error(`Dashboard: ${name} failed`, error instanceof Error ? error.name : "unknown error");
    return null;
  }
}

function Unavailable({ what }: { what: string }) {
  return <p className="notice" role="status">{what} can&apos;t be shown right now. <Link href="/dashboard">Try again</Link></p>;
}

/**
 * The signed-in start page (ADR-098, replacing ADR-020's sample preview): the getting-started steps
 * still open, the requirements waiting for the user's decision (US-48), and the newest changes other
 * people made in their projects (US-50), each a few items with a link to its full page. Only data
 * the user can already read elsewhere; each section fails on its own.
 */
export default async function DashboardPage() {
  const session = await requireTeamSession("/dashboard");
  const [queue, trails, setup, timeZone] = await Promise.all([
    section("reading reviews", () => loadReviewQueue("/dashboard")),
    section("reading the inbox", () => loadInboxTrails("/dashboard")),
    section("reading setup", () => loadSetup("/dashboard")),
    getTimeZone(),
  ]);
  const setupOpen = setup && openSetupSteps(setupFactsOf(setup));
  const waiting = queue && firstFew(queue.items);
  const inbox = trails && buildInbox(trails.trails, session.user.id);
  const changes = inbox && firstFew(inbox.items);
  const nameOf = (userId: string) => trails?.names[userId] ?? "a former member";

  return (
    <section className="scaffold-page" aria-labelledby="page-title">
      <header className="scaffold-heading dashboard-heading">
        <div>
          <h1 id="page-title">Your work</h1>
          <p>What waits for your decision and what changed in your projects.</p>
        </div>
        <Link className="button" href="/projects/new"><Plus size={16} aria-hidden="true" /> New project</Link>
      </header>

      {setup === null ? <Unavailable what="Your setup steps" /> : setupOpen && (
        <section className="panel stack" aria-labelledby="setup-heading">
          <h2 id="setup-heading">Getting started</h2>
          <p className="muted">{setupOpen.done} of {setupOpen.total} steps done</p>
          <ol className="method-list" aria-label="Steps still to do">
            {setupOpen.steps.map(step => (
              <li key={step.key}>
                <span><strong>{step.title}</strong> <span className="muted">{step.text}</span></span>
                <Link href={step.href}>{step.action}</Link>
              </li>
            ))}
          </ol>
          <p><Link href="/welcome">See every step</Link></p>
        </section>
      )}

      <section className="stack" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading">Waiting for your decision</h2>
        {queue === null || waiting === null ? <Unavailable what="Requirements waiting for your decision" /> : (
          <>
            {queue.unreadable.length > 0 && (
              <p className="notice" role="status">
                {queue.unreadable.map(project => project.name).join(", ")} can&apos;t be shown right now. Try again in a few minutes.
              </p>
            )}
            {queue.reviewable === 0 ? (
              <p className="muted">You don&apos;t record decisions in any active project. Owners, Admins, Members, and Reviewers do; Observers only read.</p>
            ) : queue.items.length === 0 ? (
              queue.unreadable.length === 0 && <p className="muted">Nothing is waiting for your decision.</p>
            ) : (
              <>
                <p className="project-count">
                  {queue.items.length === 1 ? "1 requirement" : `${queue.items.length} requirements`} waiting · {waitingText(queue.items)}
                </p>
                <RequirementRows requirements={waiting.shown.map(item => item.requirement)} label="Waiting for your decision" timeZone={timeZone} />
              </>
            )}
            <p><Link href="/reviews">{waiting.more > 0 ? `See all ${queue.items.length} in My reviews` : "Open My reviews"}</Link></p>
          </>
        )}
      </section>

      <section className="stack" aria-labelledby="changes-heading">
        <h2 id="changes-heading">Recent changes by others</h2>
        {trails === null || changes === null ? <Unavailable what="Recent changes" /> : (
          <>
            {trails.unreadable.length > 0 && (
              <p className="notice" role="status">
                Changes in {trails.unreadable.map(project => project.name).join(", ")} can&apos;t be shown right now. Try again in a few minutes.
              </p>
            )}
            {trails.projects === 0 ? (
              <p className="muted">You aren&apos;t in any active project yet. Changes other people make in your projects appear here.</p>
            ) : changes.shown.length === 0 ? (
              trails.unreadable.length === 0 && <p className="muted">Nobody else has changed anything in your projects yet.</p>
            ) : (
              <ol className="audit-list" aria-label="Recent changes by others">
                {changes.shown.map(({ project, entry }) => {
                  const link = auditEntryLink(project.id, entry);
                  const actor = entry.area === "project_settings" ? entry.projectChange.actorName : nameOf(entry.actor);
                  return (
                    <li key={`${project.id}-${entry.area}-${entry.id}`}>
                      <span className="badge">{auditAreaText[entry.area]}</span>
                      <div className="audit-body">
                        <p className="audit-text"><Link href={link.href}>{link.label}</Link>{": "}{auditEntryText(entry)}</p>
                        <p className="audit-meta">
                          {project.name} · By {actor} · <time dateTime={entry.occurredAt}>{formatDateTime(entry.occurredAt, timeZone)}</time>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <p><Link href="/notifications">Open Inbox</Link></p>
          </>
        )}
      </section>
    </section>
  );
}
