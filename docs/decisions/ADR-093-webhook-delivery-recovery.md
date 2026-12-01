ADR-093: Failed webhook deliveries are asked for again, and each delivery is processed once

Status: Accepted. Changes ADR-086, and corrects its statement that GitHub retries failed
deliveries. Also changes ADR-070, whose verification runs a `workflow_run` delivery now refreshes.

Context: ADR-086 accepted the GitHub App's webhook deliveries and assumed that "GitHub retries
failed deliveries". It doesn't: GitHub's documentation says failed deliveries are not redelivered
automatically, and that an app can list its deliveries of the past three days and redeliver them
through the REST API. A delivery fails when the API takes more than 10 seconds to answer (a cold
start on Render's free plan can), is down, or is restarting, so evidence silently stayed stale until
someone pressed Refresh. The queue of waiting refreshes is also in memory, it dropped refreshes
without a trace when full, and a repeated or replayed delivery was processed again, although
ARCHITECTURE.md asks for idempotent webhook processing. The product owner chose a redelivery sweep
over a persisted queue (2026-12-01).

Decision: While `GitHub:WebhookSecret` is set, a background service lists the app webhook's
deliveries of the last three days (`GET /app/hook/deliveries`, as the app, following the cursor in
GitHub's Link header, at most 10 pages of 100) at startup and every 15 minutes. For each delivery
(one GUID, all its attempts) that has no successful attempt and whose newest attempt got no answer
(0), a 408 or 429, or a 5xx, it asks GitHub once per process to redeliver that attempt (`POST
/app/hook/deliveries/{id}/attempts`), at most 50 per sweep, oldest first. A delivery the API refused
on purpose (401 wrong signature, 413 too large, 400 not JSON) is never asked for again. The
redelivery arrives at `POST /github/webhooks` and is checked like any other. That endpoint
remembers the `X-GitHub-Delivery` IDs of the last 2,000 deliveries it accepted, and acknowledges a
repeat with 202 without queueing work; GitHub gives a redelivery the ID of the delivery it repeats.
When the queue of 500 waiting refreshes is full, the refreshes that don't fit are counted in a
warning log. Logs name only counts, event names, and failure kinds.

Consequences: A delivery that failed while the API was cold, down, or redeploying is made up for
within 15 minutes of the API running again, for up to three days. Refreshes that were waiting in the
queue when the process stopped are still lost, since their deliveries had succeeded; the next
delivery or a manual refresh covers them. A delivery whose original attempt reached the queue but
timed out at GitHub is redelivered, then recognized by its ID and ignored, unless the process
restarted in between, in which case the refresh runs again, which only re-reads GitHub. The
remembered IDs and the requests already made live in memory, so after a restart a delivery may be
asked for once more. No new permission or setting: the app's own credentials list and redeliver its
deliveries. No migration. Rollback: remove the sweep service and the ID check.
