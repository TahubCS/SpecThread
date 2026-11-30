# Milestone progress toward sign-off (US-51)

- Task and branch: US-51 (Jira SPEC-68, epic F4 SPEC-6), `feature/milestones`, from `main` at
  `f2f293c` (after PR #49).
- Completed work: the project's Milestones page, a placeholder before, lists each milestone in
  the project's order (then the requirements with none) with its requirement count, Evidence
  complete, Accepted, waiting for a decision, and one status: Accepted, Ready for sign-off, or
  In progress. Each links to its filtered requirement list, traceability matrix, and PDF export.
  The project overview links to it beside Evidence status.
- Changed files: `app/web/src/lib/milestone-progress.ts` (new), the Milestones page, the project
  overview page, `app/web/src/app/app-shell.css`; tests `tests/api/milestone-progress.spec.ts`
  (new), `tests/e2e/milestones.spec.ts` (new), `tests/e2e/scaffold.spec.ts`; docs PROJECT,
  TESTING, `docs/decisions/ADR-082-milestone-progress.md`, this file.
- Decisions and assumptions: ADR-082. The Jira story's first wording of "Ready for sign-off"
  contradicted itself (no requirement waiting means all are decided); the story was updated to
  the three statuses above. No endpoint, migration, or variable.
- Checks (2026-11-30, local): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes` passed; the milestone-progress, milestones, and scaffold specs 11 passed;
  full `npm test` 535 passed.
- Known issues and risks: the overview link sits beside the Traceability matrix link from PR #55
  and the scaffold list changes in PRs #54 and #55, so later merges need small conflict fixes.
  The matrix link shows the placeholder until PR #55 merges.
- Next step: review and PR; then move SPEC-68 to Done once merged.
