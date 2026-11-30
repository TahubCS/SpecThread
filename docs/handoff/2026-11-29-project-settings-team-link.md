# US-46, project settings point to the team for members and invitations (2026-11-29)

- Branch: `feature/project-settings-team-link`, from `main` at `82b1932` (after PR #43), with
  `main` at `a2e49f9` (after PR #41) merged in. Independent of open PRs #38 to #40.
- Scope: Jira SPEC-63 (US-46), first story of epic F8 (SPEC-52). The project invitations and
  ownership placeholders are removed and redirect to project Settings; Settings links to the
  team's Members page; projects can't move between teams. Recorded as ADR-071.
- Completed: redirect pages for `settings/invitations` and `settings/ownership`; a "Members and
  invitations" row on project Settings; both routes dropped from `lib/scaffold-routes.ts`.
- Changed files: web `app/projects/[projectId]/settings/{page,invitations/page,ownership/page}.tsx`,
  `lib/scaffold-routes.ts`; tests `tests/e2e/projects.spec.ts`; docs DECISIONS (ADR-071),
  TESTING, this file.
- Decisions and assumptions: every member sees the row; the team Members page already allows
  every member to read it. No API, migration, or variable.
- Checks (2026-11-29, local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while
  checking, not committed): `npm run typecheck`, `npx eslint .`, `dotnet format app/api
  --verify-no-changes --no-restore` passed; `tests/e2e/projects.spec.ts` and
  `tests/e2e/scaffold.spec.ts` 21 passed; full `npm test` 474 passed before merging #41 and
  481 passed after.
- Known issues and risks: none known.
- Next step: review and merge; then US-41 (sessions) on its own branch.
