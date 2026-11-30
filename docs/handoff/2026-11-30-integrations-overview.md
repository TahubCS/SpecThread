# US-42, integrations overview (2026-11-30)

- Branch: `feature/integrations-overview`, from `main` at `56496ba` (after PR #40), with current
  `main` integrated at `cce804a` (after PRs #44 and #45). Their entries and ADRs are preserved below.
- Scope: Jira SPEC-59 (US-42), epic F8 (SPEC-52). A read-only overview: GitHub sign-in linked or
  not, every project of the user's teams with its repository or "Not connected", archived ones
  marked, grouped by team; Atlassian (Jira) and GitLab as "Not available yet". Recorded as ADR-073.
- Completed: `lib/integrations.ts` (grouping, count, planned services), `lib/integration-data.ts`
  (server-only loader over existing endpoints), the scaffold Integrations page made real, styles at
  the end of `app/public-pages.css`.
- Changed files: web `lib/integrations.ts` (new), `lib/integration-data.ts` (new),
  `app/settings/integrations/page.tsx`, `app/public-pages.css`; tests new
  `tests/e2e/integrations.spec.ts`, `tests/api/integrations.spec.ts`, `tests/e2e/scaffold.spec.ts`;
  docs DECISIONS (ADR-073), TESTING, this file.
- Decisions and assumptions: one API call per team and per project (no new endpoint); a repository
  that can't be read is shown on its row instead of failing the page. No API, migration, or variable.
- Checks (2026-11-30, local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while
  checking, not committed): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes --no-restore` passed; the integrations, scaffold, and shell specs 24 passed;
  full `npm test` 499 passed.
- Known issues and risks: none known beyond the call count in ADR-073.
- Next step: review and merge; then US-44 (getting started checklist) on its own branch.
