# GitHub webhooks keep evidence current (US-53)

- Task and branch: US-53 (Jira SPEC-70, epic F2 SPEC-4), `feature/github-webhooks`, from `main` at
  `45ea8b3` (after PR #55).
- Completed work: `POST /github/webhooks` accepts the GitHub App's signed deliveries (issues,
  pull requests, check runs and suites, releases, workflow runs), queues the requirements they
  concern, and a background worker refreshes them with the same reads and saves as the manual
  refresh, or refreshes unfinished verification runs. Unsigned or wrongly signed deliveries are
  refused; without the secret the API answers 503. Setup steps are in docs/DEPLOYMENT.md.
- Changed files: `app/api/GitHub/GitHubWebhookEndpoints.cs` (new: endpoint, queue, worker),
  `app/api/GitHub/EvidenceEndpoints.cs` (refresh split into a shared core plus a system recheck),
  `app/api/GitHub/VerificationEndpoints.cs` (run refresh core), `app/api/Program.cs`; tests
  `tests/schema/github-webhooks.spec.ts` (new), `tests/support/api-process.ts`; docs API,
  DEPLOYMENT, PROJECT, TESTING, HANDOFF, `docs/decisions/ADR-086-github-webhooks.md`, this file.
- Decisions and assumptions: ADR-086. New configuration value `GitHub:WebhookSecret`
  (`GitHub__WebhookSecret` on Render), a secret set by hand and never committed. No migration.
- Checks: `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes`, and the
  API Release build passed; `tests/schema/github-webhooks.spec.ts` 5 passed; full `npm test` 566
  passed.
- Known issues and risks: the queue is in-process and lost on restart; recorded releases aren't
  compared again by a delivery. Production needs the webhook made active on the GitHub App and the
  secret set on Render before anything changes.
- Next step: review and PR; after merging, set up the webhook (docs/DEPLOYMENT.md) and confirm a
  delivery answers 202, then move SPEC-70 to Done.
