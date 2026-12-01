# Webhook deliveries suggest closing pull requests (US-57)

- Task and branch: US-57 (Jira SPEC-74, epic F2 SPEC-4), `feature/webhook-suggestions`, from
  `main` at `de7d4ca` (after PR #60).
- Completed work: confirmed that a signed `pull_request` delivery whose text closes a linked
  issue already creates a pending suggestion. The delivery refreshes the requirements linking
  that issue (ADR-086), and a refresh looks for closing pull requests (ADR-056). No code
  changed: a test now covers it, and the docs say so.
- Changed files: `tests/schema/github-webhooks.spec.ts` (new test), `docs/PROJECT.md` (the
  suggestion story), `docs/TESTING.md`, this file.
- Decisions and assumptions: none new; ADR-056 and ADR-086 already cover it. Suggestions are never
  linked on their own (ADR-036).
- Checks: `tests/schema/github-webhooks.spec.ts` 6 passed, `npm run typecheck` and `npx eslint`
  passed. The full suite wasn't run locally because only a test and docs changed; CI runs it.
- Known issues and risks: none known. It works only once the webhook is set up in production
  (docs/DEPLOYMENT.md).
- Next step: review and PR; after merging, move SPEC-74 to Done.
