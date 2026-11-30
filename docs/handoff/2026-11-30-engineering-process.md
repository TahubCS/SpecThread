# Engineering process: handoff and decision files, migration counts, CI shards

- Task and branch: `feature/engineering-process`, from `main` at `56496ba`. No Jira story (the
  product owner asked for these process fixes without one).
- Completed work:
  - Handoffs and decisions (ADR-076): docs/HANDOFF.md keeps only the shared state, open risks,
    and the handoff format; the earlier entries moved unchanged to
    docs/handoff/archive/2026-09-19-to-2026-11-29.md. Each task writes
    docs/handoff/YYYY-MM-DD-<branch>.md; new ADRs are files in docs/decisions/. AGENTS.md,
    DECISIONS.md, and docs/contextmap.md say so. tests/api/docs.spec.ts checks unique ADR
    numbers, decision file names, no new entries in DECISIONS.md above ADR-075, no task entry in
    HANDOFF.md, and a title and next step in each task handoff.
  - Migration counts: three schema specs compare the migration history with
    `migrationCount()` (tests/support/migrations.ts) less the migrations they roll back.
  - CI (ADR-077): `static` (lint, type checking, format), three `test` shards, and `verify`,
    which passes only when both pass; a newer push to a pull request cancels its older run.
- Changed files: AGENTS.md; docs/HANDOFF.md, DECISIONS.md, TESTING.md, contextmap.md; new
  docs/handoff/archive/2026-09-19-to-2026-11-29.md, this file,
  docs/decisions/ADR-076-handoff-and-decision-files.md, ADR-077-ci-test-shards.md;
  .github/workflows/ci.yml; new tests/api/docs.spec.ts, tests/support/migrations.ts; updated
  tests/schema/evidence.spec.ts, github-repository.spec.ts, reviews.spec.ts.
- Decisions and assumptions: ADR-076, ADR-077. The F8 branches opened before this change
  (ADR-071 to ADR-075 in DECISIONS.md) keep their ADRs there and move their "Current task"
  entry into their own handoff file when they merge `main`; the docs test fails until they do.
  Branch rules and deploy-api depend on a check named `verify`, so that name is kept.
- Checks (2026-11-30, local): `npm run lint`, `npm run typecheck`, `git diff --check` passed;
  tests/api/docs.spec.ts passed (2) and failed as expected with a duplicate ADR number added;
  tests/schema/evidence.spec.ts, github-repository.spec.ts, reviews.spec.ts passed (32).
  `npx playwright test --shard=N/3 --list` gives 169, 161, and 163 tests. The workflow itself
  is checked by this pull request's own CI run.
- Known issues and risks: shards split by spec file, so their times differ (shard 1 is all
  browser specs). Each run uses more runner minutes, because setup repeats on each job.
- Next step: review and PR; check the three shards' times on the PR's run. Then the glossary on
  the thread, releases, and PDF (item 13), and the complete evidence thread.
