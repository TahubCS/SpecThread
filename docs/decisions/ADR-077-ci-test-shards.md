ADR-077: CI splits the Playwright suite across three parallel jobs

Status: Accepted

Context: The `verify` job ran lint, type checking, `dotnet format`, and the whole Playwright
suite on one runner with one worker. By November 2026 the suite had about 490 tests and took
about 15 minutes, long enough that the 15-minute job limit cancelled a pull request's checks
before they finished. Each pushed change waited that long for a result, and several pushes to one
pull request each ran in full.

Decision: The `static` job runs lint, type checking, and `dotnet format` once. Three `test`
jobs each run `npm test -- --shard=N/3`, so Playwright gives each about a third of the spec files;
each job builds the web app and the API itself, as before, and uploads its report when it fails.
The `verify` job keeps its name, needs both, runs even when one fails, and passes only when
`static` and every shard passed, so branch rules and `deploy-api` still depend on one check named
`verify`. A shard may run for 45 minutes. A newer push to a pull request cancels that pull
request's older run; runs on `main` are never cancelled, so a deploy never stops halfway.

Consequences: A result arrives in roughly the time of the slowest shard plus its setup (installing
packages and Chromium, building the web app and API) instead of the whole suite. Each run uses
more runner minutes, because setup repeats on four runners. Spec files are the unit of
splitting, so a shard's time depends on which files it gets; more shards are a one-line change
when the suite grows. Workers stay at one per runner, so specs that share ports and databases
are unaffected. Rollback: restore the single `verify` job from before this ADR.
