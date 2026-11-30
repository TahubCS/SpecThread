# Traceability matrix (US-49)

- Task and branch: US-49 (Jira SPEC-66, epic F4 SPEC-6), `feature/traceability-matrix`, from
  `main` at `f2f293c` (after PR #49).
- Completed work: the project's Traceability matrix, a placeholder before, is a table of the
  active requirements against milestone, criteria version, each part of the Evidence complete
  rule, Evidence complete, and the latest decision. Cells say Met, Missing, or Not available in
  words. It filters by milestone, each row opens its requirement, and the project overview links
  to it beside Evidence status.
- Changed files: `app/web/src/lib/traceability.ts` (new), `app/web/src/app/projects/[projectId]/
  matrix/page.tsx` and `matrix.module.css` (new), the project overview page; tests
  `tests/api/traceability.spec.ts` (new), `tests/e2e/matrix.spec.ts` (new),
  `tests/e2e/scaffold.spec.ts`; docs PROJECT, TESTING, `docs/decisions/ADR-081-traceability-matrix.md`,
  this file.
- Decisions and assumptions: ADR-081. No endpoint, migration, or variable.
- Checks (2026-11-30, local): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes` passed; the traceability, matrix, and scaffold specs 10 passed; full
  `npm test` 536 passed.
- Known issues and risks: `teams.module.css` uses `var(--app-muted)`, which no stylesheet
  defines, so those captions inherit the text colour; not changed here.
- Next step: review and PR; then move SPEC-66 to Done once merged.
