# Project insights (US-58)

- Task and branch: US-58 (Jira SPEC-75, epic F5 SPEC-7), `feature/project-insights`, from `main`
  at `de7d4ca` (after PR #60).
- Completed work: the placeholder `/projects/{id}/insights` now shows the share of active
  requirements that is Evidence complete and Accepted, the median days to the current decision,
  the median and longest time waiting for one, and the requirements created in each of the last 8
  weeks in the viewer's time zone. The project overview links to it.
- Changed files: `app/web/src/lib/insights.ts` (new), the insights page and its CSS module, the
  project overview; tests `tests/api/insights.spec.ts`, `tests/e2e/insights.spec.ts` (new),
  `tests/e2e/scaffold.spec.ts`; docs PROJECT, HANDOFF, `docs/decisions/ADR-090-project-insights.md`,
  this file.
- Decisions and assumptions: ADR-090. No endpoint, migration, or configuration. Only the current
  decision is known per requirement, and the wording says so.
- Checks: `npm run typecheck`, `npx eslint`, and `dotnet format app/api --verify-no-changes`
  passed; full `npm test` 577 passed before merging `main` (PR #61); after the merge, typecheck,
  lint, and the scaffold, insights, and unlinked tests passed.
- Known issues and risks: the "See what's waiting" link opens the project Reviews page, which is a
  placeholder until PR #62 merges. PRs #61-#63 change the same HANDOFF placeholder line.
- Next step: review and PR; after merging, move SPEC-75 to Done.
