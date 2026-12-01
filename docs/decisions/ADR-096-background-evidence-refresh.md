ADR-096: The requirement page refreshes evidence in the background

Status: Accepted. Changes ADR-048.

Context: "Refresh from GitHub" read every linked item, its checks, its release contents, and the
pull requests that mention its issues in one request, then saved. ADR-048 gave that call 55 seconds
in the web app, under the page's 60-second Vercel limit, but the first refresh of a requirement with
many links could still approach it, and a request cut off by the platform shows the user nothing.
Since ADR-086 the API has a background worker that runs the same refresh for webhook deliveries. The
product owner chose to move the manual refresh onto it (2026-12-01).

Decision: `POST /requirements/{id}/evidence/refresh?background=true` checks the caller, role,
archived state, and repository as the direct refresh does, puts the requirement on the worker's queue,
and answers 202. A full queue (500 waiting refreshes) answers 409 and queues nothing. `GET
/requirements/{id}/evidence/refresh` tells any member whether a refresh asked for in the background
is still updating (until a refresh that started after the request finishes) and how the last one
ended, as the status and detail the direct refresh would have answered (409, 502, 503). The worker
saves as for a webhook delivery: it checks the requirement, project, and repository again under the
team lock, without a membership check, since the role was checked when the refresh was asked for.
The web app's Refresh queues the refresh, then waits up to 8 seconds for it, so a small refresh
shows its result or error as before; otherwise the page says "Still reading GitHub", asks every
3 seconds, and reloads its data when it's done. The direct refresh stays for other callers.

Consequences: No request depends on how long GitHub takes to read many links. Statuses live in the
API process: after a restart nothing is updating and a member presses Refresh again, and a status is
kept an hour after it finishes. A member's refresh waits behind webhook refreshes already queued. A
member who loses their role after asking still gets that one refresh, as with a webhook delivery. No
migration. Rollback: call the direct refresh from the web app again and remove the background mode,
the status endpoint, and the tracker.
