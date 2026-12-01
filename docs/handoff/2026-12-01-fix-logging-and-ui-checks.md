# Safe failure logs, keyboard and phone-width checks, and post-deploy checks

- Task and branch: audit follow-ups #4 and #5 and the post-deploy checks (no Jira key),
  `fix/logging-and-ui-checks`, from `main` at `bf0fd53` (after PR #69).
- Completed work:
  - Post-deploy checks, read-only: the Grafana dashboard `specthread-service-health` is imported;
    the six uptime checks in docs/OBSERVABILITY.md exist and were all up for the last hour; web
    traces carry a 16-character hashed `client.address`, so `TELEMETRY_IP_HASH_KEY` works. Tempo
    shows one webhook delivery since the webhook went live (GitHub's ping, 202); no real issue or
    pull request change has arrived yet. Not done (needs a signed-in person): one real verification
    run, and closing a linked issue to watch it update.
  - Preferences error, found in Tempo: on 2026-11-30 about 18:55 UTC, saving Preferences
    (`PUT /me/preferences`) waited about 9 seconds before the API began opening its first database
    connection, so the web app's 10-second limit cut it off. The API's readiness check logs
    "Database readiness check failed: OperationCanceledException" after every deploy for the
    same reason, and several 10-second page timeouts on 2026-12-01 about 01:56 UTC look the same.
    No change here: warming the connection at startup conflicts with "startup never touches the
    database" (ARCHITECTURE.md), so it needs a decision.
  - Failure logs: the 33 server actions and routes that logged whole error objects now log
    `errorSummary(error)` (`lib/error-summary.ts`): the error's kind, plus the app's own
    "<call> returned <status>." message, never another message, cause, or stack.
  - Keyboard and phone width: `expectFitsPhone` and `activateWithKeyboard` in tests/e2e/fixtures.ts;
    phone-width checks in the documents, export, follow-ups, milestones, and unlinked activity specs;
    one step done from the keyboard in each of those with a primary action and in the matrix, inbox,
    my-reviews, project reviews, audit, releases, verification, and insights specs.
- Changed files: `app/web/src/lib/error-summary.ts` (new) and the 12 files that log failures under
  `app/web/src/app/projects/`; `tests/api/error-summary.spec.ts` (new); `tests/e2e/fixtures.ts` and 13
  browser specs; docs OBSERVABILITY and TESTING; this file.
- Decisions and assumptions: none new. The logging rule follows AGENTS.md and the existing
  name-only pattern.
- Checks: `npm run typecheck` and `npx eslint --max-warnings 0` passed. No tests were run locally,
  as the product owner asked; CI runs them.
- Known issues and risks: the slow first database connection after a deploy remains (see above).
  The Vercel connector still lacks access to the `tahubcs-projects` team, so Vercel runtime logs
  weren't read; Grafana traces were enough here.
- Next step: open the pull request and let CI run; then decide how to handle the slow first database
  connection (for example a longer web timeout for writes, or a warm-up the team accepts in an ADR).
