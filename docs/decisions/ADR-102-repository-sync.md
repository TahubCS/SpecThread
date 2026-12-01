ADR-102: Repository sync shows how a project's evidence keeps up with GitHub, and the other planned pages are removed

Status: Accepted. Changes ADR-092 (the placeholders it kept).

Context: Since ADR-086, ADR-093, and ADR-096, evidence updates from GitHub without anyone pressing
Refresh, but a delivery that never came or a refresh that failed left only a warning in the API's
logs, which nobody on a team can read; a requirement just looked current when it wasn't. A
placeholder at `/projects/{id}/repository/sync` ("Inspect sync status and failures") was reserved
for this. Three other placeholders, requirement templates, saved views, and requirement
dependencies, had no story, no decision, and nothing linking to them; saved views and dependencies
overlap filters in the page address and follow-ups (ADR-052). The product owner chose to build
Repository sync and remove the other three (2026-12-01).

Decision: Migration RepositorySyncEvents adds `repository_sync_events` (RLS on, no browser-role
grants). Each webhook delivery about a connected repository adds a record per active project it
concerns: the GitHub event and how many refreshes it queued (`queued`), none (`received`), or had
to drop because the queue was full (`dropped`). Each background refresh of a requirement's links or
verification runs, from a delivery or a member's background refresh, adds `saved` or `failed` with
a stable failure name (`unavailable`, `not_installed`, `not_configured`, `changed`, `archived`,
`not_found`, `error`), never GitHub's text. The worker records through a fresh database context, so
a failed refresh's unsaved reads are never saved. Recording never fails the delivery or refresh;
a failure to record is logged by kind. Records older than 14 days are deleted when the project
next records one. `GET /projects/{id}/repository/sync` gives any member the connected repository,
when GitHub last sent a delivery, the failures of the last 24 hours, and the newest 100 records.
The Repository sync page shows them in plain words, linked from the project overview and
repository settings. The requirement templates, saved views, and requirement dependencies pages,
and the now unused placeholder components, are removed; their addresses answer not found.

Consequences: A team can see when GitHub last reported a change and why a refresh failed, without
reading logs. Manual direct refreshes are not recorded, since their result is shown to the person
who pressed Refresh. Redelivery requests (ADR-093) are app-wide and not shown per project. Each
delivery adds a database write. Removing a placeholder is undone by restoring its page from version
control. Rollback: the rollback script drops the table and every record; remove the recording calls
and the page.
