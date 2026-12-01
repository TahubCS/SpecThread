# Test the team project parser without the server

- Task and branch: audit follow-up #16 (no Jira key), `fix/team-project-parser-test`, from `main` at
  `23ea1df`.
- Completed work: `TeamProject` and `parseTeamProject` moved from the server-only
  `lib/team-projects.ts` to `lib/team-types.ts`, beside the other team parsers, and are covered by
  tests/api/response-parsers.spec.ts: the documented shape, another team's project refused, the wrong
  archive state refused, and malformed fields. Behaviour is unchanged.
- Changed files: `app/web/src/lib/team-types.ts`, `app/web/src/lib/team-projects.ts`,
  `app/web/src/lib/integration-data.ts`, `app/web/src/app/teams/[teamId]/archive/actions.ts`,
  `app/web/src/components/teams/team-project-table.tsx`,
  `app/web/src/components/teams/restore-project-button.tsx`, `tests/api/response-parsers.spec.ts`,
  `docs/TESTING.md`, this file.
- Decisions and assumptions: none.
- Checks: `npm run typecheck` and `npx eslint --max-warnings 0` passed. Tests run in CI only, as the
  product owner asked.
- Known issues and risks: none known.
- Next step: merge after CI.
