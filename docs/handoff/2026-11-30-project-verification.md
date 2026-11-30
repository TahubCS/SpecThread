# A project's verification runs (US-56)

- Task and branch: US-56 (Jira SPEC-73, epic F3 SPEC-5), `feature/project-verification`, from
  `main` at `de7d4ca` (after PR #60).
- Completed work: `GET /projects/{projectId}/verification/runs` (newest 100 across the project's
  requirements, with `more`) and `GET /projects/{projectId}/verification/runs/{runId}`. The
  placeholder pages `/projects/{id}/verification` (settings line, counts by outcome, run list) and
  `/projects/{id}/verification/{runId}` (one run's details and GitHub logs) now show them. The
  project overview links to the list.
- Changed files: `app/api/GitHub/ProjectVerificationEndpoints.cs` (new),
  `app/api/GitHub/VerificationEndpoints.cs` (maps them); web `lib/verification.ts`
  (`ProjectVerificationRun`, parsers, `verificationRunCounts`), `lib/project-data.ts` (loaders),
  both pages and their CSS module, the project overview; tests
  `tests/schema/project-verification.spec.ts`, `tests/api/project-verification.spec.ts`,
  `tests/e2e/project-verification.spec.ts` (new), `tests/e2e/scaffold.spec.ts`; docs API, PROJECT,
  HANDOFF, `docs/decisions/ADR-089-project-verification-runs.md`, this file.
- Decisions and assumptions: ADR-089. No migration, no configuration, no GitHub calls.
- Checks: `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes`, and the
  API build passed; full `npm test` 579 passed.
- Known issues and risks: counts describe only the newest 100 runs. PRs #61 and #62 change the
  same HANDOFF placeholder line, so whichever merges later resolves it.
- Next step: review and PR; after merging, move SPEC-73 to Done.
