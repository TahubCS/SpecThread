# Integrate the Inbox with current main

- Task and branch: SPEC-67, PR #56 on `feature/inbox`.
- Completed work: Merged current `main`, restored `/notifications` as the Inbox, and restored
  its workspace navigation. The email preference remains accessible from the Settings sidebar.
- Changed files: inbox page and styles, workspace navigation and route catalog, scaffold and
  notification settings tests, and the related project, test, and decision records.
- Decisions and assumptions: [ADR-084](../decisions/ADR-084-inbox.md) replaces the redirect
  introduced by ADR-080. The number avoids the matrix decision in PR #55 and the decisions
  in PRs #54 and #57.
- Checks: `npm run lint`, `npm run typecheck`, `dotnet restore app/api --locked-mode`,
  `dotnet tool restore`, and `dotnet format app/api --verify-no-changes --no-restore` passed.
  The focused Playwright run built both apps and passed all 25 docs, inbox, notification
  settings, scaffold, and shell tests. GitHub Actions runs the full suite on the merge commit.
- Known issues and risks: The review queue, matrix, and milestones branches also update the
  scaffold test. Keep every connected route when resolving those branches against newer bases.
- Next step: Confirm GitHub Actions passes on PR #56 before merging it through GitHub.
