# My reviews: requirements waiting for my decision (US-48)

- Task and branch: US-48 (Jira SPEC-65, epic F5 SPEC-7), `feature/my-reviews`, from `main` at
  `f2f293c` (after PR #49).
- Completed work: the sidebar's Reviews page, a placeholder before, lists the requirements
  waiting for the signed-in user's decision across every active project where their role records
  decisions: no decision yet, criteria changed after it, or changed since. Evidence complete ones
  come first, then the longest-waiting, grouped by project; each opens the requirement. A project
  whose requirements can't be read is named; Observers and users with nothing waiting see a
  plain message.
- Changed files: `app/web/src/lib/review-queue.ts` (new), `app/web/src/lib/review-queue-data.ts`
  (new), `app/web/src/app/reviews/page.tsx`; tests `tests/api/review-queue.spec.ts` (new),
  `tests/e2e/my-reviews.spec.ts` (new), `tests/e2e/scaffold.spec.ts`; docs PROJECT, TESTING,
  HANDOFF (placeholder count), `docs/decisions/ADR-079-my-reviews.md`, this file.
- Decisions and assumptions: ADR-079. A current "more evidence requested" decision isn't listed:
  it waits on the team until the requirement or its evidence changes. No endpoint, migration, or
  variable.
- Checks: see the pull request; run before it was opened.
- Known issues and risks: one API read per reviewable project; a user in many projects waits
  for all of them.
- Next step: review and PR; then move SPEC-65 to Done once merged.
