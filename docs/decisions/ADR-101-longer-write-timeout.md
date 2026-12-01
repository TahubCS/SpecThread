ADR-101: Writes from the web app wait 30 seconds for the API

Status: Accepted. Changes ADR-046.

Context: ADR-046 gave every call from the web app to the API a 10-second timeout and retries a
GET once, but never a write. Production traces show the API's first database connection after a
deploy or restart can take about 10 seconds to open: on 2026-11-30 about 18:55 UTC a Preferences
save (`PUT /me/preferences`) waited about 9 seconds before the API began connecting, the web app
gave up at 10 seconds, and the user saw an error although nothing was wrong. The API's readiness
check fails the same way after every deploy. Reads recover through their retry (several page loads
that took about 12.6 seconds still succeeded); writes have none. The product owner chose a longer
write timeout over opening a database connection at startup, which ARCHITECTURE.md rules out
(2026-12-01).

Decision: `apiFetch` gives a write (any method but GET) 30 seconds by default instead of 10. Reads
keep 10 seconds and one retry. Calls that already ask for longer keep their own limit (the 55-second
GitHub writes of ADR-048).

Consequences: A save made while the API opens its first database connection succeeds, a few seconds
late, instead of failing. A write that really hangs takes up to 30 seconds to show its error. The
limit relies on Vercel letting requests run past 30 seconds on pages without their own
`maxDuration`; production traces show requests of 12.6 seconds completing there. If a slow save
ever ends at Vercel's limit instead, that page needs a `maxDuration` as in ADR-048. Nothing is retried, so nothing runs twice. Rollback: set the
write default back to 10 seconds.
