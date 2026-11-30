# Authors can't accept their own requirements (US-52)

- Task and branch: US-52 (Jira SPEC-69, epic F5 SPEC-7), `feature/no-self-accept`, from `main` at
  `dd3ff6c` (after PR #51), with `main` merged at `45ea8b3` (after PR #55).
- Completed work: the API refuses an "accepted" decision from the requirement's author (403 with
  a message); the author may still reject or ask for more evidence. The requirement page doesn't
  offer Accept to its author and says why.
- Changed files: `app/api/Requirements/ReviewEndpoints.cs`, `app/web/src/lib/reviews.ts`
  (`decisionsFor`), `app/web/src/components/review-panel.tsx`, the requirement page; tests
  `tests/schema/reviews.spec.ts`, `tests/schema/team-roles.spec.ts`, `tests/schema/comments.spec.ts`,
  `tests/e2e/reviews.spec.ts`, `tests/api/project-data.spec.ts`; docs API, PROJECT, HANDOFF
  (open risk removed), `docs/decisions/ADR-085-authors-cannot-accept.md`, this file.
- Decisions and assumptions: ADR-085, from the product owner's decision on 2026-11-30. "Author"
  is the requirement's creator. No migration or variable.
- Checks (2026-11-30, local): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes` passed; the review, team-role, comment, project-data, glossary, and export
  specs passed; full `npm test` 538 passed before merging `main` and 562 passed after (with PRs
  #54 and #55 in).
- Known issues and risks: the My reviews and matrix browser tests (from PRs #54 and #55) had the
  owner accept their own requirement; they are changed here. PR #57's milestones test was changed
  on its own branch to have a Reviewer accept. ADR-083 and ADR-084 were taken by My reviews and the
  inbox, so this decision is ADR-085.
- Next step: review and PR; then update those PRs' tests and move SPEC-69 to Done once merged.
