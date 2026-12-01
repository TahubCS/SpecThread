ADR-097: Each user's writes are rate limited, with a tighter limit on new comments

Status: Accepted. Changes ADR-059.

Context: The API had no request limits beyond Better Auth's own sign-in limits. Every member, an
Observer included, can post comments, and each new comment or reply emails the requirement's
author and the thread's participants individually (ADR-059), so one member, or a script holding a
member's session, could flood a thread's inboxes and use up the email provider's quota, and any
write endpoint could be called in a tight loop. The product owner chose per-user limits
(2026-12-01).

Decision: ASP.NET Core's rate limiter counts each signed-in user's writes (every method but GET,
HEAD, and OPTIONS) in fixed one-minute windows: `RateLimits:WritesPerMinute`, 60 when unset. New
comments and replies (`POST /requirements/{id}/comments`) also count against
`RateLimits:CommentsPerMinute`, 10 when unset. A write past either limit is refused before it
reaches the endpoint with 429, a `Retry-After` header, and the detail "You're making changes too
quickly. Wait a minute and try again.", which the comment form shows, keeping the text. Reads,
anonymous requests (refused with 401 anyway), and GitHub's signed webhook deliveries are not
limited. A value that isn't a positive whole number stops the API at startup. The test harness
sets both limits far above what tests reach; tests/schema/rate-limits.spec.ts checks the limits
with low values.

Consequences: Counts live in each API process, so a second running copy would double them; the
API runs as one Render instance. A burst of fast edits by one person, such as linking many items
from a script, waits up to a minute after 60 writes. Comment emails are still sent one by one, but
at most 10 comments a minute per member trigger them. Metrics carry the policy name, never the user.
No migration. Rollback: remove `AddSpecThreadRateLimits` and `UseRateLimiter`.
