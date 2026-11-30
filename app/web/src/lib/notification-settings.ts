/**
 * A user's notification settings (US-39, ADR-080). Comment emails are the only notification
 * SpecThread sends to members (ADR-059), so there is one setting, on by default.
 */
export type NotificationSettings = { commentEmails: boolean; updatedAt: string | null };

/** Validates notification settings from an API response. Throws when the shape is not the documented one. */
export function parseNotificationSettings(value: unknown): NotificationSettings {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || typeof item.commentEmails !== "boolean" ||
      (item.updatedAt !== null && (typeof item.updatedAt !== "string" || Number.isNaN(Date.parse(item.updatedAt))))) {
    throw new Error("The API returned unexpected notification settings.");
  }
  return { commentEmails: item.commentEmails, updatedAt: item.updatedAt as string | null };
}
