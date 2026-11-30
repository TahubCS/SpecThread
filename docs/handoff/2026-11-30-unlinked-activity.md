# Unlinked GitHub activity (US-54)

- Task and branch: US-54 (Jira SPEC-71, epic F2 SPEC-4), `feature/unlinked-activity`, from `main`
  at `dcca8b3` (after PR #56).
- Completed work: `GET /projects/{projectId}/repository/unlinked` lists the connected repository's
  50 most recently updated issues and pull requests that no active requirement links, newest
  first. The placeholder page `/projects/{id}/repository/unlinked` now shows them, with a form on
  each to link it to an active requirement (Owners, Admins, Members of an active project), through
  the existing link endpoint. The project overview links to it when a repository is connected.
- Changed files: `app/api/GitHub/EvidenceUnlinkedEndpoints.cs` (new),
  `app/api/GitHub/EvidenceEndpoints.cs` (maps it), `app/api/GitHub/GitHubClient.cs`
  (`ListRecentItemsAsync`, search parsing shared with the title search, `UpdatedAt` on search
  items); `scripts/test-github.mjs` (search sorts by `updated_at` and returns it); web
  `lib/unlinked.ts` (new), `lib/github-data.ts` (`listUnlinkedActivity`),
  `app/projects/evidence-actions.ts` (`linkUnlinkedItem`), `components/unlinked-link-form.tsx`
  and `components/unlinked.module.css` (new), the unlinked page, the project overview; tests
  `tests/schema/unlinked-activity.spec.ts`, `tests/e2e/unlinked-activity.spec.ts`,
  `tests/api/unlinked.spec.ts` (new), `tests/e2e/scaffold.spec.ts`; docs API, PROJECT, HANDOFF,
  `docs/decisions/ADR-087-unlinked-activity.md`, this file.
- Decisions and assumptions: ADR-087. No migration and no new configuration. Items linked only by
  archived requirements count as unlinked. Only issues and pull requests are listed.
- Checks: `npm run typecheck`, `npx eslint`, `dotnet format app/api --verify-no-changes`, and the
  API build passed; full `npm test` 571 passed before merging `main` (PRs #57, #59); after the
  merge, typecheck, lint, and the scaffold, unlinked, milestones, projects, and evidence tests (45)
  passed.
- Known issues and risks: each visit makes one GitHub search call (30 a minute per installation);
  only the 50 most recently updated items are checked.
- Next step: review and PR; after merging, move SPEC-71 to Done.
