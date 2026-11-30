# Authors can't accept their own requirements (US-52)

- Task and branch: US-52 (Jira SPEC-69, epic F5 SPEC-7), `feature/no-self-accept`, from `main` at
  `dd3ff6c` (after PR #51).
- Completed work: the API refuses an "accepted" decision from the requirement's author (403 with
  a message); the author may still reject or ask for more evidence. The requirement page doesn't
  offer Accept to its author and says why.
- Changed files: `app/api/Requirements/ReviewEndpoints.cs`, `app/web/src/lib/reviews.ts`
  (`decisionsFor`), `app/web/src/components/review-panel.tsx`, the requirement page; tests
  `tests/schema/reviews.spec.ts`, `tests/schema/team-roles.spec.ts`, `tests/schema/comments.spec.ts`,
  `tests/e2e/reviews.spec.ts`, `tests/api/project-data.spec.ts`; docs API, PROJECT, HANDOFF
  (open risk removed), `docs/decisions/ADR-083-authors-cannot-accept.md`, this file.
- Decisions and assumptions: ADR-083, from the product owner's decision on 2026-11-30. "Author"
  is the requirement's creator. No migration or variable.
- Checks: see the pull request; run before it was opened.
- Known issues and risks: open PRs #54, #55, and #57 have browser tests in which the owner accepts
  a requirement they created; they need a teammate to accept instead once this merges.
- Next step: review and PR; then update those PRs' tests and move SPEC-69 to Done once merged.
