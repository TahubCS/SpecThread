# Repository sync page, and the other planned pages removed

- Task and branch: audit follow-up #3 (no Jira key), `feature/repository-sync`, from `main` at `23ea1df`.
- Completed work: webhook deliveries and background refreshes are recorded per project in the new
  `repository_sync_events` table (kept 14 days) and shown on `/projects/{id}/repository/sync`, linked
  from the project overview and repository settings: when GitHub last reported a change, failures in
  the last 24 hours, and each delivery and refresh with why a refresh failed. The requirement
  templates, saved views, and requirement dependencies placeholders and the unused placeholder
  components are removed; no page is a placeholder any more.
- Changed files: API `GitHub/RepositorySyncEndpoints.cs` (new), `GitHub/GitHubWebhookEndpoints.cs`
  (recording), `Data/ProductModels.cs`, `Data/SpecThreadDbContext.cs`, `Program.cs`, migration
  RepositorySyncEvents and snapshot; web `lib/repository-sync.ts` (new), `lib/github-data.ts`, the sync
  page, project overview, repository settings, `app-shell.css`, `lib/scaffold-routes.ts`, removed pages
  and `components/scaffold-page.tsx`, `components/scaffold-navigation.tsx`;
  `scripts/generate-repository-sync-events.mjs` (new), `scripts/test-database.mjs`; tests
  `tests/schema/repository-sync.spec.ts`, `tests/api/repository-sync.spec.ts`,
  `tests/e2e/repository-sync.spec.ts` (new), `tests/e2e/projects.spec.ts`, `tests/e2e/scaffold.spec.ts`;
  docs API, DATABASE, ARCHITECTURE, TESTING, HANDOFF, `docs/schema/repository-sync-events*.sql`, ADR-102.
- Decisions and assumptions: ADR-102 (the product owner's choice, 2026-12-01). ADR-101 is taken by
  the open timeout PR, so this is ADR-102. Manual direct refreshes and app-wide redelivery requests
  are not recorded per project.
- Checks: `npm run typecheck`, `npx eslint --max-warnings 0`, `dotnet build app/api --configuration
  Release` (0 warnings), `dotnet format app/api --verify-no-changes`, and `dotnet ef migrations
  has-pending-model-changes` passed. Tests run in CI only, as the product owner asked.
- Known issues and risks: each webhook delivery now adds one database write; a write that fails is
  only logged. Rolling the migration back needs the API rolled back first.
- Next step: merge after CI; CI applies the migration on merge (ADR-044).
