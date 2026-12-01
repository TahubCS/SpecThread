# Longer timeout for writes from the web app

- Task and branch: the Preferences save error found in production traces (no Jira key),
  `fix/slow-save-timeout`, from `main` at `23ea1df` (after PR #70).
- Completed work: `apiFetch` (`app/web/src/lib/api.ts`) gives writes 30 seconds by default instead
  of 10; reads keep 10 seconds and one retry; the 55-second GitHub writes are unchanged. A browser
  test delays a Preferences save by 12 seconds and checks it still succeeds.
- Changed files: `app/web/src/lib/api.ts`, `tests/e2e/preferences.spec.ts`,
  `docs/decisions/ADR-101-longer-write-timeout.md`, `docs/TESTING.md`, this file.
- Decisions and assumptions: ADR-101 (changes ADR-046). Vercel lets this project's requests run past
  10 seconds without a `maxDuration` (traces show 12.6-second requests completing); 30 seconds is
  assumed to be within that limit.
- Checks: `npm run typecheck` and `npx eslint --max-warnings 0` passed. Tests run in CI only, as the
  product owner asked.
- Known issues and risks: the first database connection after a deploy is still slow; this only
  stops it from failing saves. Reads still pay a 10-second timeout before their retry.
- Next step: merge after CI; if saves still fail right after a deploy, look at why the API's first
  Supabase connection takes about 10 seconds.
