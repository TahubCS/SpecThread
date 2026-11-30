# US-44, getting started checklist with guided setup (2026-11-30)

- Branch: `feature/getting-started`, from `main` at `56496ba`, with `main` integrated at
  `06c598d`.
- Scope: Jira SPEC-61 (US-44), epic F8 (SPEC-52). Welcome shows a checklist from real data; Project
  setup reuses the create-project form; Repository setup lists projects and opens repository
  settings, marking connected ones; nothing new is stored. Recorded as ADR-074.
- Completed: `lib/getting-started.ts` (steps, progress, requirement total),
  `lib/getting-started-data.ts` (server-only loader over existing endpoints), the three scaffold
  pages made real, `app/welcome/getting-started.module.css`.
- Changed files: web `lib/getting-started.ts` (new), `lib/getting-started-data.ts` (new),
  `app/welcome/{page.tsx,getting-started.module.css (new)}`, `app/onboarding/{project,repository}/page.tsx`;
  tests new `tests/e2e/getting-started.spec.ts`, `tests/api/getting-started.spec.ts`,
  `tests/e2e/scaffold.spec.ts`; docs DECISIONS (ADR-074), TESTING, this file.
- Decisions and assumptions: the first requirement step links to the first active project the user
  can edit; a repository that can't be read leaves its step "Couldn't be checked". No API,
  migration, or variable.
- Checks (2026-11-30, local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while
  checking, not committed): `npm run typecheck`, `npx eslint`, `dotnet format app/api
  --verify-no-changes --no-restore` passed; the getting-started, scaffold, shell, protection, and
  onboarding specs 40 passed; full `npm test` 499 passed.
- Known issues and risks: the getting-started and integrations loaders read repository details
  separately; they could share one helper if this is revisited.
- Next step: review and merge; then US-37 (preferences) or US-36 (help).
