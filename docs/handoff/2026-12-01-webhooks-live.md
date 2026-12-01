# GitHub webhooks are live in production

- Task and branch: production setup of US-53 (Jira SPEC-70), `docs/webhooks-live`, from `main` at
  the merge of PR #65.
- Completed work: the product owner set `GitHub__WebhookSecret` on Render, deployed the API, and
  made the GitHub App's webhook active with URL `<API>/github/webhooks`, the same secret, and the
  events Issues, Pull request, Check run, Check suite, Release, and Workflow run, following
  docs/DEPLOYMENT.md ("Webhooks"). GitHub's delivery answered 202 (2026-12-01). docs/HANDOFF.md now
  records webhooks as live and keeps only the remaining limits as risks.
- Changed files: `docs/HANDOFF.md`, this file.
- Decisions and assumptions: none new (ADR-086). The secret lives only on Render and in the GitHub
  App settings.
- Checks: docs only; no code changed, so no tests were run for this change. The 202 was read in the
  GitHub App's Recent Deliveries.
- Known issues and risks: recorded releases still need a manual refresh; webhook refreshes waiting
  in memory are lost on an API restart.
- Next step: a real end-to-end check (close an issue linked to a requirement and see it update
  without Refresh); after this PR merges, nothing else is pending for SPEC-70.
