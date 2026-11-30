# The evidence thread shows every recorded event (US-47)

- Task and branch: US-47 (Jira SPEC-64, epic F4 SPEC-6), `feature/complete-thread`, from `main`
  at `06c598d`, with `main` integrated at `6bdcd22` (after PR #48).
- Completed work: the evidence thread now also lists requirement changes (edits, archive and
  restore, milestones), releases recorded for the project that include the requirement,
  verification runs requested and finished, follow-up links added and removed, and comments
  posted, edited, and deleted (never their text). Each has its own marker and links to its
  release page, run log, other requirement, or the comments. Each secondary source is read on
  its own; when one fails, a notice names it and the rest shows.
- Changed files: `app/web/src/lib/thread.ts`, the evidence thread page; tests
  `tests/api/thread.spec.ts`, `tests/e2e/thread.spec.ts`; docs PROJECT, TESTING,
  `docs/decisions/ADR-078-complete-evidence-thread.md`, this file.
- Decisions and assumptions: ADR-078. No endpoint, migration, or variable. A recorded release is
  placed by when it was recorded; the record's "created" entry is skipped because the thread
  already shows the creation.
- Checks (2026-11-30, local): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes` passed; full `npm test` 510 passed before merging `main`; after merging,
  the docs and thread specs passed.
- Known issues and risks: the page makes twelve API reads.
- Next step: review and PR; then move SPEC-64 to Done once merged.
