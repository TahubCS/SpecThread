# Fix the intermittent onboarded-cookie failure in the setup-check fault test (2026-11-30)

- Branch: `fix/onboarding-fault-cookie`, from `main` at `f2f293c` (after PR #49).
- Task: `tests/e2e/onboarding.spec.ts` "when the setup check fails, signed-in pages still load and
  the landing Dashboard link still works" failed once in a full local `npm test` (537 passed,
  1 failed) at `expect((await context.cookies()).some(cookie => cookie.name ===
  ONBOARDED_COOKIE)).toBe(false)`: the onboarded cookie was present while `GET /onboarding` was
  meant to be failing. Find the cause and fix it without retrying or loosening the test.
- Root cause (test setup, not product code): the test used one browser context, so one cookie jar,
  for all three faults (401, 500, dropped connection), and called `clearApiFaults` while the
  `/teams` page was still open. After load, Next.js prefetches the sidebar links (`/dashboard`,
  `/notifications`, `/reviews`, `/projects`, `/teams/new`, sent with `next-router-prefetch: 1`).
  Each prefetch passes the page gate (`app/web/src/proxy.ts`), which asks the API `GET /onboarding`
  because no cookie is set yet. A prefetch that reached the test API proxy between
  `clearApiFaults` and the next iteration's `failApi` got a real "completed" answer, and the gate
  correctly set the cookie in the shared jar; the next iteration's assertion then saw it.
- Evidence: a temporary diagnostic spec (removed) logged the prefetch requests starting 2–14 ms
  after `clearApiFaults`; with a 1 s pause between clear and the next `failApi`, every prefetch
  response carried `Set-Cookie: specthread.onboarded` and the next iteration saw the cookie. The
  unchanged test under load (`--repeat-each=40 --workers=8`) failed 6 of 40 at that assertion.
- Ruled out: `apiFetch`'s single GET retry (300 ms after a 500 or a dropped connection) lands
  after the next fault is registered, so it fails again and does not set the cookie by itself;
  `failApi` takes effect before it returns (the proxy stores the fault before answering 204);
  the landing page `/` is public and does not run the setup check; the first iteration cannot leak
  because no page exists before its fault is registered.
- Completed: each fault now runs in its own browser context, which is closed before the faults are
  cleared, so a late prefetch has no cookie jar to write to. The final "API answers again" step
  uses a fresh context. The cookie assertion's message names the fault. The test's intent and
  assertions are unchanged. docs/TESTING.md notes that a context should be closed before its
  user's faults are cleared or changed.
- Changed files: `tests/e2e/onboarding.spec.ts`, `docs/TESTING.md`, this file. No product code,
  API, migration, environment variable, or ADR.
- Decisions and assumptions: the gate setting the cookie from a successful prefetch check is
  correct product behavior (ADR-042, ADR-045), so the product is unchanged.
- Checks (2026-11-30, local Linux, Node 24.22.3, .NET SDK 10.0.404): the fixed test
  `--repeat-each=40 --workers=8` 40 passed; the whole onboarding spec `--repeat-each=10`
  40 passed; with the gate temporarily made to treat a failed check as completed (reverted), the
  fixed test failed at the cookie assertion with `{"status":401}`, so it still catches that bug;
  `npm run lint` and `npm run typecheck` passed; full `npm test`: see the PR description.
- Known issues and risks: other fault tests that clear or change faults while a page is still open
  could in principle see the same kind of leak; none was observed.
- Next step: review and merge the pull request.
