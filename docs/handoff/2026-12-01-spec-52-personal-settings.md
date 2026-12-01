# F8 personal settings

- Task and branch: SPEC-52 on `feature/spec-52-personal-settings`.
- Completed work: Preferences (SPEC-55) saves Light, Dark, or System and applies it before the
  page renders. Accessibility (SPEC-57) saves motion, text size, and link styling. Your data
  (SPEC-60) explains stored data and provides a caller-scoped JSON download. The eight other F8
  stories are already on `main`.
- Changed files: preference endpoints and migrations under `app/api`, shared theme styles and
  the three settings flows under `app/web/src`, browser and schema tests, and API and database docs.
- Decisions: ADR-099 and ADR-100. Light is the default, and a browser where a theme was saved can
  show it while signed out. System is resolved by the browser. The data download omits authentication
  credentials, session metadata, and shared evidence snapshots.
- Checks passed for `npm run lint`, `npm run typecheck`, `npm run build:api`, C# format
  verification, and the EF pending-model check. The Playwright server built the production web app.
- The F8 regression run and related sign-in, comments, and evidence tests passed (121 tests).
  A second run passed all three selected tests, including the final light and dark sweep.
  The full local run was stopped after four browser timeouts with five workers. All four
  tests passed on rerun with fewer workers. CI runs the full suite.
- Next step: review the pull request and run CI before merge. CI applies migrations on merge.

## Integration with PR #69

The merge preserves the live dashboard and webhook reliability changes from PR #69. Shared
project tabs keep the theme-aware colors and scalable text. Test databases apply the webhook
indexes before the display migrations, and rolling back display preferences keeps those indexes.
The F8 ADRs use 099 and 100 to preserve the numbers already assigned on main.

All 40 focused dashboard, evidence refresh, webhook, and F8 tests passed after the merge.
Lint, type checking, the Release API build, C# formatting, and the EF model check also passed.
