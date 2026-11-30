import type { Project } from "./projects";
import { AUDIT_AREAS, type AuditEntry } from "./requirement-events";

/** The most changes the inbox shows at once (US-50). */
export const INBOX_MAX = 100;

/** One change in the inbox: an audit trail entry with the project it was made in. */
export type InboxItem = { project: Project; entry: AuditEntry };

/** Reads the `?area=` filter: one of the audit trail's areas, or null for all of them. */
export function inboxArea(value: unknown): AuditEntry["area"] | null {
  return typeof value === "string" && (AUDIT_AREAS as readonly string[]).includes(value) ? value as AuditEntry["area"] : null;
}

/**
 * Merges the audit trails of the user's active projects into one inbox (US-50): other people's
 * changes only, of one area when `area` is set, newest first, at most INBOX_MAX. `more` says
 * whether older matching changes were left out. Each project's trail is itself its newest 200
 * changes (ADR-065), so an inbox over many busy projects can miss changes older than those.
 */
export function buildInbox(trails: { project: Project; entries: AuditEntry[] }[], userId: string, area: AuditEntry["area"] | null = null): {
  items: InboxItem[]; more: boolean;
} {
  const items = trails
    .filter(({ project }) => project.archivedAt === null)
    .flatMap(({ project, entries }) => entries
      .filter(entry => entry.actor !== userId && (area === null || entry.area === area))
      .map(entry => ({ project, entry })))
    .sort((a, b) => Date.parse(b.entry.occurredAt) - Date.parse(a.entry.occurredAt) ||
      a.project.id.localeCompare(b.project.id) || b.entry.id.localeCompare(a.entry.id));
  return { items: items.slice(0, INBOX_MAX), more: items.length > INBOX_MAX };
}
