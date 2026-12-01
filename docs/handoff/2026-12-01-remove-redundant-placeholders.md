# Remove redundant placeholder pages

- Task and branch: product owner request (2026-12-01), `feature/remove-redundant-placeholders`, from
  `main` after PR #66.
- Completed work: removed nine `ScaffoldPage` placeholders whose content already lives on finished
  pages (project activity, evidence coverage, repository overview, and six requirement subpages)
  and their route catalog entries. Six placeholders for unbuilt work remain.
- Changed files: the nine `page.tsx` files (deleted), `app/web/src/lib/scaffold-routes.ts`,
  `docs/HANDOFF.md`, `docs/decisions/ADR-092-remove-redundant-placeholders.md`, this file.
- Decisions and assumptions: ADR-092. No page linked to the removed routes, so they now answer
  the not-found page.
- Checks: `npm run typecheck` and `npx eslint` passed; `tests/e2e/scaffold.spec.ts`,
  `tests/e2e/shell.spec.ts`, and `tests/e2e/requirements.spec.ts` (47 tests) passed. The full suite
  wasn't run locally; CI runs it.
- Known issues and risks: none known.
- Next step: review and PR.
