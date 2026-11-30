# A project's Reviews page (US-55)

- Task and branch: US-55 (Jira SPEC-72, epic F5 SPEC-7), `feature/project-reviews`, from `main` at
  `74d4ca9` (after PR #59).
- Completed work: the placeholder `/projects/{id}/reviews` now counts the project's active
  requirements as Waiting for a decision, Accepted, More evidence requested, or Rejected, and
  lists the waiting ones (Evidence complete first, then the longest-waiting) with why each waits.
  Every member reads it; Observers and archived projects are told they can't decide. The project
  overview links to it beside Milestones and the traceability matrix.
- Changed files: `app/web/src/lib/review-queue.ts` (`waitingIn`, `decisionCounts`,
  `WAITING_REASON_TEXT`; `reviewQueue` now builds on `waitingIn`), the reviews page and its CSS
  module (new), the project overview page, `app/web/src/app/app-shell.css` (`.section-links`);
  tests `tests/e2e/project-reviews.spec.ts` (new), `tests/api/review-queue.spec.ts`,
  `tests/e2e/scaffold.spec.ts`; docs PROJECT, HANDOFF, `docs/decisions/ADR-088-project-reviews.md`,
  this file.
- Decisions and assumptions: ADR-088. No endpoint, migration, or configuration.
- Checks: `npm run typecheck`, `npx eslint`, and `dotnet format app/api --verify-no-changes`
  passed; full `npm test` 571 passed before merging `main` (PR #60, API only); after the merge,
  typecheck and the API build passed.
- Known issues and risks: none known. PR #61 changes the same HANDOFF placeholder line, so
  whichever merges second resolves it.
- Next step: review and PR; after merging, move SPEC-72 to Done.
