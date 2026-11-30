# The evidence thread shows every recorded event (US-47)

- Task and branch: US-47 (Jira SPEC-64, epic F4 SPEC-6), `feature/complete-thread`, from `main`
  at `06c598d`, with `main` integrated at `6bdcd22` (after PR #48).
- Completed work: the evidence thread now also lists requirement changes (edits, archive and
  restore, milestones), releases recorded for the project that include the requirement,
  verification runs requested and finished, follow-up links added and removed, and comments
  posted, edited, and deleted (never their text). Each has its own marker and links to its
  release page, run log, other requirement, or the comments. Each secondary source is read on
  its own; when one fails, a notice names it and the rest shows. After review: a release stays on
  the thread of a requirement whose included change was since removed or moved away (the release
  API's new `formerRequirements`, kept across a refresh), and the thread says when only the newest
  50 verification runs are shown.
- Changed files: `app/web/src/lib/thread.ts`, `releases.ts`, `verification.ts`, the evidence thread
  page; `app/api/GitHub/ReleaseEndpoints.cs`; tests `tests/api/thread.spec.ts`,
  `tests/api/releases.spec.ts`, `tests/schema/releases.spec.ts`, `tests/e2e/thread.spec.ts`; docs
  API, PROJECT, TESTING,
  `docs/decisions/ADR-078-complete-evidence-thread.md`, this file.
- Decisions and assumptions: ADR-078. No new endpoint, migration, or variable; the release
  response gains `formerRequirements`. A recorded release is
  placed by when it was recorded; the record's "created" entry is skipped because the thread
  already shows the creation.
- Checks (2026-11-30, local): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes` passed; full `npm test` 510 passed before merging `main`; after merging,
  the docs and thread specs passed. After the review fix (and `main` with PR #49 merged in by a
  teammate's agent): the release and thread specs (schema, api) 11 passed; full `npm test` 536 passed.
- Known issues and risks: the page makes twelve API reads.
- Next step: review and PR; then move SPEC-64 to Done once merged.
