/**
 * A project's repository sync activity (ADR-102, docs/API.md `GET /projects/{id}/repository/sync`):
 * the webhook deliveries GitHub sent about the connected repository and the background refreshes
 * that followed, newest first, kept for 14 days.
 */
export type RepositorySyncEvent = {
  id: string;
  kind: "delivery" | "refresh" | "verification_refresh";
  gitHubEvent: string | null;
  requirementId: string | null;
  requirementTitle: string | null;
  result: "received" | "queued" | "dropped" | "saved" | "failed";
  refreshes: number | null;
  failure: string | null;
  occurredAt: string;
};

export type RepositorySync = {
  repository: string | null;
  lastDeliveryAt: string | null;
  failuresLast24Hours: number;
  events: RepositorySyncEvent[];
  more: boolean;
};

/** How many records the API returns at most; `more` says older ones are kept. */
export const REPOSITORY_SYNC_MAX = 100;

const KINDS = ["delivery", "refresh", "verification_refresh"] as const;
const RESULTS = ["received", "queued", "dropped", "saved", "failed"] as const;
const isDate = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));
const isTextOrNull = (value: unknown) => value === null || typeof value === "string";
const isCount = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** Validates a project's sync activity from an API response. Throws when the shape is not the documented one. */
export function parseRepositorySync(value: unknown): RepositorySync {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || !isTextOrNull(item.repository) ||
      (item.lastDeliveryAt !== null && !isDate(item.lastDeliveryAt)) || !isCount(item.failuresLast24Hours) ||
      !Array.isArray(item.events) || item.events.length > REPOSITORY_SYNC_MAX || typeof item.more !== "boolean") {
    throw new Error("The API returned unexpected repository sync activity.");
  }
  return {
    repository: item.repository as string | null, lastDeliveryAt: item.lastDeliveryAt as string | null,
    failuresLast24Hours: item.failuresLast24Hours as number, events: item.events.map(parseEvent), more: item.more,
  };
}

function parseEvent(value: unknown): RepositorySyncEvent {
  const item = value as Record<string, unknown> | null;
  const delivery = item?.kind === "delivery";
  if (typeof item !== "object" || item === null || typeof item.id !== "string" ||
      !(KINDS as readonly unknown[]).includes(item.kind) || !(RESULTS as readonly unknown[]).includes(item.result) ||
      delivery !== ["received", "queued", "dropped"].includes(item.result as string) ||
      (delivery ? typeof item.gitHubEvent !== "string" || !isCount(item.refreshes) || item.requirementId !== null
        : item.gitHubEvent !== null || item.refreshes !== null || typeof item.requirementId !== "string") ||
      !isTextOrNull(item.requirementTitle) || (item.result === "failed") !== (typeof item.failure === "string") ||
      !isTextOrNull(item.failure) || !isDate(item.occurredAt)) {
    throw new Error("The API returned unexpected repository sync activity.");
  }
  return {
    id: item.id, kind: item.kind as RepositorySyncEvent["kind"], gitHubEvent: item.gitHubEvent as string | null,
    requirementId: item.requirementId as string | null, requirementTitle: item.requirementTitle as string | null,
    result: item.result as RepositorySyncEvent["result"], refreshes: item.refreshes as number | null,
    failure: item.failure as string | null, occurredAt: item.occurredAt,
  };
}

const EVENT_TEXT: Record<string, string> = {
  issues: "an issue", pull_request: "a pull request", check_run: "a check", check_suite: "a check suite",
  release: "a release", workflow_run: "a workflow run",
};

/** Why a refresh didn't save, in plain words; the API sends a stable name, never GitHub's text. */
export function syncFailureText(failure: string): string {
  switch (failure) {
    case "unavailable": return "GitHub couldn't be reached or was rate limiting";
    case "not_installed": return "the SpecThread app is no longer installed on the repository";
    case "not_configured": return "GitHub isn't set up for this SpecThread deployment";
    case "changed": return "the links changed while GitHub was being read; the next refresh tries again";
    case "archived": return "the requirement or project is archived";
    case "not_found": return "the requirement or item no longer exists";
    default: return "something unexpected went wrong";
  }
}

/**
 * What one record says happened, without the requirement's name, which the page shows as a link.
 * Deliveries name what GitHub reported; refreshes say whether the linked evidence was saved.
 */
export function syncEventText(event: RepositorySyncEvent): string {
  if (event.kind === "delivery") {
    const what = `GitHub reported a change to ${EVENT_TEXT[event.gitHubEvent ?? ""] ?? "the repository"}`;
    const count = event.refreshes ?? 0;
    const requirements = count === 1 ? "1 requirement" : `${count} requirements`;
    if (event.result === "dropped") return `${what}; ${requirements} couldn't be queued to refresh because too many were waiting`;
    if (event.result === "queued") return `${what}; ${requirements} queued to refresh`;
    return `${what}; nothing linked here was affected`;
  }
  const subject = event.kind === "verification_refresh" ? "Verification runs" : "Linked evidence";
  return event.result === "saved"
    ? `${subject} refreshed from GitHub`
    : `${subject} couldn't be refreshed: ${syncFailureText(event.failure ?? "")}`;
}
