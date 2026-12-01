import type { Metadata } from "next";
import Link from "next/link";
import { buildInbox, inboxArea, INBOX_MAX } from "@/lib/inbox";
import { loadInboxTrails } from "@/lib/inbox-data";
import { getTimeZone } from "@/lib/preference-data";
import { formatDateTime } from "@/lib/projects";
import { AUDIT_AREAS, auditAreaText, auditEntryLink, auditEntryText } from "@/lib/requirement-events";
import { requireTeamSession } from "@/lib/teams";

export const metadata: Metadata = { title: "Inbox" };

/**
 * The inbox (US-50): the newest changes other people made across the user's active projects,
 * merged from each project's audit trail (ADR-065) and worded the same way, newest first. It can
 * be limited to one kind of change with `?area=`. Each entry opens its requirement or Settings history.
 * Comment activity shows only the action, actor, and time. Unreadable projects are named.
 */
export default async function Page({ searchParams }: PageProps<"/notifications">) {
  const session = await requireTeamSession("/notifications");
  const area = inboxArea((await searchParams).area);
  const [{ trails, names, unreadable, projects }, timeZone] = await Promise.all([loadInboxTrails("/notifications"), getTimeZone()]);
  const { items, more } = buildInbox(trails, session.user.id, area);
  const nameOf = (userId: string) => names[userId] ?? "a former member";

  return (
    <section className="scaffold-page" aria-labelledby="page-title">
      <header className="scaffold-heading">
        <h1 id="page-title">Inbox</h1>
        <p>What other people changed across your projects, newest first.</p>
      </header>
      <nav className="inbox-filter" aria-label="Kinds of change">
        <Link href="/notifications" aria-current={area === null ? "page" : undefined}>All</Link>
        {AUDIT_AREAS.map(value => (
          <Link key={value} href={`/notifications?area=${value}`} aria-current={area === value ? "page" : undefined}>
            {auditAreaText[value]}
          </Link>
        ))}
      </nav>
      {unreadable.length > 0 && (
        <p className="notice" role="status">
          Changes in {unreadable.map(project => project.name).join(", ")} can&apos;t be shown right now. Try again in a few minutes.
        </p>
      )}
      {projects === 0 ? (
        <p className="notice">You aren&apos;t in any active project yet. Changes other people make in your projects appear here.</p>
      ) : items.length === 0 ? (
        // With a project unread, it may hold changes, so nothing is claimed.
        unreadable.length === 0 && (
          <p className="notice">{area === null ? "Nobody else has changed anything in your projects yet." : `No ${auditAreaText[area].toLowerCase()} changes by other people yet.`}</p>
        )
      ) : (
        <>
          <ol className="audit-list" aria-label="Inbox">
            {items.map(({ project, entry }) => {
              const link = auditEntryLink(project.id, entry);
              const actor = entry.area === "project_settings" ? entry.projectChange.actorName : nameOf(entry.actor);
              return (
                <li key={`${project.id}-${entry.area}-${entry.id}`}>
                  <span className="badge">{auditAreaText[entry.area]}</span>
                  <div className="audit-body">
                    <p className="audit-text">
                      <Link href={link.href}>{link.label}</Link>
                      {": "}{auditEntryText(entry)}
                    </p>
                    <p className="audit-meta">
                      {project.name} · By {actor} · <time dateTime={entry.occurredAt}>{formatDateTime(entry.occurredAt, timeZone)}</time>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          {more && <p className="muted audit-note">Showing the newest {INBOX_MAX} changes. Each project&apos;s audit trail lists more.</p>}
        </>
      )}
    </section>
  );
}
