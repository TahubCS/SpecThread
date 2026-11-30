ADR-086: GitHub webhooks refresh linked evidence and verification runs

Status: Accepted. Changes the GitHub App setup in ADR-032 (webhook inactive) to an active webhook.

Context: Links, checks, link suggestions, release contents, and verification runs changed in
SpecThread only when someone pressed Refresh, so a merged pull request or a finished check could
look stale for days. The architecture names "GitHub APIs and webhooks", and the product owner
decided on 2026-11-30 (US-53, Jira SPEC-70) to move toward automation.

Decision: The API accepts the SpecThread GitHub App's webhook deliveries at `POST
/github/webhooks`, which needs no sign-in. A delivery is accepted only when its
`X-Hub-Signature-256` is the HMAC-SHA256 of the raw body with `GitHub:WebhookSecret`, compared
in constant time; otherwise it is refused with 401 and nothing changes. Without the secret the
API starts normally and answers 503. Bodies over 1 MB are refused. The API reads only the
repository and installation IDs and, by event: the issue or pull request number (`issues`,
`pull_request`, plus issues a pull request's text says it closes, for link suggestions); the
commit and pull requests a check ran on (`check_run`, `check_suite`); the release tag
(`release`); and nothing more for `workflow_run`. Other events, items nobody links,
repositories or installations no active project connects, and archived requirements are
acknowledged with 202 and ignored. The payload is never logged.

The delivery is answered with 202 at once. The requirements it concerns go on an in-process
queue, and a background worker refreshes each one with the same GitHub reads and saves as the
manual refresh (`RefreshLinksAsync`), or, for a workflow run, the requirement's unfinished
verification runs (`RefreshRunsCoreAsync`). Because no person is acting, the worker locks the
project's team and checks the requirement, project, and repository again before saving, without
a membership check; nothing it saves is attributed to a person.

Consequences: Evidence updates within seconds of GitHub's change once the webhook is set up
(docs/DEPLOYMENT.md). The queue lives in the API process, so a restart loses waiting refreshes;
the next delivery or a manual refresh makes up for it, and the manual refresh stays. A
requirement already waiting isn't queued twice, and the queue holds at most 500. Recorded
releases on the Releases tab are not compared again by a delivery. GitHub retries failed
deliveries, which is safe because a refresh only re-reads GitHub. A new configuration value,
`GitHub:WebhookSecret` (`GitHub__WebhookSecret` on Render), holds a secret and is never
committed. Rollback: remove the endpoint and worker, and set the GitHub App's webhook inactive.
