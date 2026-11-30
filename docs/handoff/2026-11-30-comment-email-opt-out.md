# US-39, turn comment emails on or off

- Task and branch: Jira SPEC-56 (US-39), epic F8 (SPEC-52); `feature/comment-email-opt-out`, from
  `main` at `f2f293c`.
- Completed work: Notification settings has one switch, "Email me about comments on
  requirements", on by default, saved to the user's account through the API. Comment and reply
  emails skip members who turned it off; everyone else is emailed as before, and the comment is
  unaffected. `/notifications` (the Inbox placeholder) redirects to `/settings/notifications`, and
  the Inbox links in the workspace sidebar and top bars are gone. Also fixed in the shared form
  CSS, for Preferences too: the checkbox sat below its label (the shared text-box rule made it
  36px tall), and the first field had an extra gap from React's hidden action input.
- Changed files: API new `Preferences/NotificationEndpoints.cs`, migration
  `20261130173437_NotificationSettings` (+ Designer, snapshot), `Data/{TeamModels,SpecThreadDbContext}.cs`,
  `Projects/MemberEndpoints.cs` (`commentEmails`), `Program.cs`; web new
  `lib/notification-settings.ts`, `app/settings/notification-actions.ts`,
  `components/notification-settings-form.tsx`, `app/settings/notifications/page.tsx`,
  `app/notifications/page.tsx` (redirect), `lib/{comments,projects,scaffold-routes}.ts`,
  `components/{app-frame,workspace-sidebar,preferences-form}.tsx`, `preferences-form.module.css`;
  scripts new `generate-notification-settings.mjs`, `test-database.mjs`; docs new
  `docs/decisions/ADR-080-comment-email-opt-out.md`, `docs/schema/notification-settings{,-rollback}.sql`,
  API, ARCHITECTURE, DATABASE, TESTING, this file; tests new
  `tests/schema/notification-settings.spec.ts`, `tests/e2e/notification-settings.spec.ts`,
  `tests/api/{comments,project-data}.spec.ts`, `tests/e2e/{scaffold,shell}.spec.ts`.
- Decisions and assumptions: ADR-080 (079 is the Help PR #52, 078 the thread PR #51). One global
  switch and removing the Inbox were the product owner's choices when the story was planned. The
  opt-out travels in the project member list, so members can see who turned emails off; the list
  already shows their names and addresses. A member list without the field counts as on, so the
  web works with the previous API. The migration must be applied before this API is deployed.
- Checks (local, .NET SDK 10.0.115 with `global.json` pointed at 10.0.100 only while checking, not
  committed): `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes`
  passed; `dotnet ef migrations has-pending-model-changes` reports none; the notification
  settings (schema and e2e), preferences, comments, project data, scaffold, shell, and docs specs
  passed; full `npm test`: see the PR.
- Known issues and risks: Help (#52) also edits `tests/e2e/scaffold.spec.ts` next to the
  `/notifications` line, so whichever merges second needs that small conflict resolved. Emails
  are only logged in tests, so the skip is covered by the recipient unit test and the member-list
  API test, not by reading a sent email.
- Next step: open the PR and review it; then US-40 (accessibility preferences) on its own branch.
