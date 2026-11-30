# US-37, preferences for time zone, start page, and archived requirements

- Task and branch: Jira SPEC-54 (US-37), epic F8 (SPEC-52); `feature/preferences`, from `main` at
  `56496ba`, with `main` merged in up to `6bdcd22` (after #48, the engineering process). PR #49.
  The criteria were updated with the product owner's answers: the zone applies to pages, not
  emails or PDFs; it is chosen from the server's list with a device button; "show archived"
  applies to requirement lists.
- Completed work:
  - API: migration UserPreferences (`user_preferences`, RLS, constraints) with
    `scripts/generate-user-preferences.mjs` and `docs/schema/user-preferences{,-rollback}.sql`;
    `Preferences/PreferenceEndpoints.cs` (`GET`/`PUT /me/preferences`, `GET /time-zones`).
  - Web: `lib/preferences.ts`, `lib/preference-data.ts`, `components/time-zone.tsx` (context),
    `components/preferences-form.tsx` (+ CSS module), `app/settings/{page.tsx,preference-actions.ts}`,
    `app/start/page.tsx`; `formatDate`/`formatDateTime` take a zone; every page and component that
    shows dates passes it; the project and team layouts and the Sessions page provide it; the
    Requirements tab's Archived section; `DEFAULT_AFTER_SIGN_IN` and "Back to app" point to `/start`.
- Changed files: API `Data/{TeamModels,SpecThreadDbContext}.cs`, `Program.cs`,
  `Preferences/PreferenceEndpoints.cs` (new), migration + designer + snapshot;
  `scripts/{generate-user-preferences (new),test-database}.mjs`, `docs/schema/user-preferences*.sql`;
  web files above plus 13 project pages, 3 team pages, the Sessions page, 10 components,
  `lib/{projects,app-navigation}.ts`; tests new `tests/{schema,api,e2e}/preferences.spec.ts`,
  `tests/e2e/{auth,protection,scaffold}.spec.ts`, `tests/schema/teams-api.spec.ts` (rolls back
  UserPreferences before Teams); docs DECISIONS (ADR-075), API, DATABASE, ARCHITECTURE, TESTING,
  this file.
- Decisions and assumptions: ADR-075. The public invitation preview stays in UTC.
- Environment change: apply UserPreferences before deploying the API (CI does on merge). No new
  variable.
- Checks (local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while checking, not
  committed): `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes
  --no-restore` passed; `dotnet ef migrations has-pending-model-changes` reported none; the
  preferences specs (schema 5, api 4, e2e 6) passed; full `npm test` 523 passed after merging
  `main` at `06c598d`. After merging #47 and #48: see the PR.
- Known issues and risks: each page that shows dates makes one more API call for preferences,
  cached per render; signing in goes through one more redirect (`/start`).
- Next step: review and merge PR #49; then US-39 (comment email opt-out) on its own branch.
