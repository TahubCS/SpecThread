# Project settings history (US-45)

- **Task and branch** — SPEC-62, under F8 (SPEC-52), on `feature/project-settings-history` from
  `e800a08`, after PR #65.
- **Completed work** — Project settings history records project creation, rename, archive, restore,
  and GitHub repository changes. All team members can open the newest-first list from Settings or
  the project audit trail. Inbox includes other people's project settings changes, with its own
  Project settings filter. The migration starts the list with existing creations and connections.
- **Changed files** — The project and repository mutations, audit API, `ProjectEvent` model and
  migration, SQL generator and harness, project Settings and audit pages, Inbox, API parsers,
  Playwright specs, and project, database, API, architecture, testing, and shared handoff docs.
- **Decisions and assumptions** — [ADR-091](../decisions/ADR-091-project-settings-history.md).
  A replacement records both operations at one timestamp. Former members remain named by their
  account's current display name.
- **Checks** — `npm run typecheck`, `npx eslint --max-warnings 0`, `dotnet format app/api
  --verify-no-changes`, the Release API build, and `dotnet ef migrations has-pending-model-changes`
  passed. The generator reproduced both SQL scripts. Targeted Playwright runs passed 22 API,
  schema, and docs tests and 54 browser tests. The full 597-test run with two workers reported
  585 passes, three failures, and nine tests that did not run. The new browser test now waits for
  the exact save failure message and passed three repeats. The two schema suites affected by Docker
  port collisions passed all 11 tests with one worker.
- **Known issues and risks** — The previous API can serve requests between migration and deployment.
  Changes made during that window may be absent. The backfill can only use stored creations and
  current connections.
- Next step: Merge the pull request after review and CI, then move SPEC-62 to Done and link it.
