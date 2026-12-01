/**
 * What a failure log may say about an error (AGENTS.md, docs/OBSERVABILITY.md "Never recorded"):
 * its kind, plus its message only when it is this app's own "<call> returned <status>." error, so the
 * API status stays visible. Never any other message, the cause, or the stack: a JSON parse error
 * quotes the start of the response body, and a network error's cause names hosts and addresses.
 */
export function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  return OWN_STATUS_MESSAGE.test(error.message) ? `${error.name}: ${error.message}` : error.name;
}

/** "Create project returned 500." or "GET /projects/:id/export returned 502.", and nothing else. */
const OWN_STATUS_MESSAGE = /^[A-Za-z][\w /:.-]* returned \d{3}\.$/;
