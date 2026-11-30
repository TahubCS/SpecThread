# US-36, help articles

- Task and branch: Jira SPEC-53 (US-36), epic F8 (SPEC-52); `feature/help-articles`, from `main`
  at `06c598d`, with `main` merged in up to `f2f293c` (after #48, the engineering process, and #49, preferences).
- Completed work: a searchable Help index and eight articles at readable addresses
  (`/help/<slug>`): getting started, writing requirements, linking evidence, Evidence complete,
  reviewing, team roles, releases, and a Glossary built from `lib/glossary.ts`. Unknown addresses
  answer 404. `lib/help-articles.ts` (articles, `findArticle`, `searchArticles`),
  `components/help-index.tsx` (search as you type), `components/help.module.css`, and the two
  scaffold Help pages made real.
- Changed files: web `lib/help-articles.ts` (new), `components/{help-index.tsx,help.module.css}`
  (new), `app/help/page.tsx`, `app/help/[article]/page.tsx`; tests new `tests/e2e/help.spec.ts`,
  `tests/api/help.spec.ts`, `tests/e2e/{scaffold,shell}.spec.ts`; docs new
  `docs/decisions/ADR-079-help-articles.md`, TESTING, this file.
- Decisions and assumptions: ADR-079 (first written as ADR-076; renumbered when #48 took 076 and
  077, and again because the open #51 uses 078). The article text follows the ADRs on `main`; Preferences (#49) isn't described yet. No
  API, migration, or variable.
- Checks (local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while checking, not
  committed): `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes
  --no-restore` passed; the help, scaffold, shell, and protection specs passed; full `npm test`
  516 passed, 524 after merging `main` at `4419cf8`, and 541 after merging `main` at `f2f293c`.
- Known issues and risks: articles must be kept in step with the rules they describe (for
  example the Evidence complete rule); search covers titles and summaries, not article bodies.
- Next step: open the PR and review it; then US-45 (project settings history) on its own branch.
