# Evidence reliability fixes from the gap audit

- Task and branch: the top gaps of the 2026-12-01 repository audit (no Jira key), `fix/evidence-reliability`,
  from `main` at `375cbac` (after PR #67).
- Completed work:
  - Webhooks (ADR-093): failed deliveries of the last three days are asked for again at startup and
    every 15 minutes; a delivery repeated under the same `X-GitHub-Delivery` is processed once; a
    full queue logs what it dropped. New tests cover `check_suite`, `release`, and `workflow_run`
    deliveries and the 1 MB limit.
  - Verification runs (ADR-094): a run GitHub never lists ends as `not_started` 30 minutes after it
    was requested, so the requirement can run again, with a note on the page; refreshing runs of an
    archived requirement or project answers 409.
  - Recorded releases (ADR-095): linking, confirming a suggestion, and refreshing (by hand or from a
    webhook) compare new changes with the project's recorded releases, so the release part of
    Evidence complete no longer waits for "Compare again".
  - Background refresh (ADR-096): the requirement page's Refresh queues the refresh on the API's
    worker and waits up to 8 seconds; a longer one shows "Still reading GitHub" and polls.
    New `POST .../evidence/refresh?background=true` and `GET .../evidence/refresh`.
  - Rate limits (ADR-097): 60 writes and 10 new comments a minute per user, 429 past them;
    `RateLimits__WritesPerMinute` and `RateLimits__CommentsPerMinute` override.
  - Dashboard (ADR-098): real data (open setup steps, waiting decisions, others' changes) replaces the
    sample preview; `/teams/{id}/activity` redirects to Inbox.
  - Migration WebhookLookupIndexes: six indexes for webhook lookups by repository.
  - Parser tests for invitations and notification settings.
- Changed files: API `GitHub/` (webhook endpoint and worker, new `GitHubWebhookRedelivery.cs` and
  `EvidenceRefreshTracker.cs`, client, evidence, releases, verification), `RateLimiting/RateLimitSetup.cs`,
  `Program.cs`, `Requirements/CommentEndpoints.cs`, `Data/SpecThreadDbContext.cs`, the migration and
  snapshot; web dashboard, evidence panel and actions, verification note, release copy, help text,
  comment action, welcome page, team activity, CSS (the preview's rules removed); deleted
  `dashboard-preview.tsx` and `team-planned-section.tsx`; `scripts/test-github.mjs`,
  `scripts/start-test-web.mjs`, `scripts/generate-webhook-lookup-indexes.mjs`, `playwright.config.ts`;
  tests in `tests/schema` (github-webhooks, verification, releases, evidence, new rate-limits),
  `tests/api` (verification, new evidence-refresh, dashboard-sections, response-parsers),
  `tests/e2e` (home, releases, new dashboard); docs API, ARCHITECTURE, DATABASE, DEPLOYMENT,
  TESTING, HANDOFF, `docs/schema/webhook-lookup-indexes*.sql`, ADR-093 to ADR-098.
- Decisions and assumptions: ADR-093 to ADR-098, choices made by the product owner on 2026-12-01.
  ADR-092 belongs to the open branch `feature/remove-redundant-placeholders`, so numbering starts at
  093. GitHub gives a redelivery the GUID of the delivery it repeats (ADR-093 relies on it).
- Checks: `npm run typecheck` and `npx eslint --max-warnings 0` passed; `dotnet build app/api
  --configuration Release` passed with 0 warnings; `dotnet format app/api --verify-no-changes`
  passed; `dotnet ef migrations has-pending-model-changes` reported no changes. Run locally before
  the product owner asked for tests to run only in CI: `tests/schema/github-webhooks.spec.ts`
  11 passed (without the later redelivery test), `tests/schema/verification.spec.ts` and
  `tests/api/verification.spec.ts` 9 passed. Every other new or changed test (releases, evidence,
  rate limits, dashboard, response parsers, home, releases e2e) was not run locally; CI runs them.
- Known issues and risks: refresh statuses, rate-limit counts, and remembered delivery IDs are in
  memory and assume one API instance. A verification run listed by GitHub more than 30 minutes after
  dispatch is given up on. A run that was `running` and disappeared stays `running`.
  `parseTeamProject` still has no browser-free test (server-only module). The Preferences page
  error the product owner saw earlier could not be reproduced; the page shows its error page when
  any of its three API reads fails, which a slow Render cold start can cause.
- Next step: open the pull request, let CI run the full suite, and fix whatever it reports; after
  merging, check in the GitHub App's Recent Deliveries that failed deliveries show redeliveries.
