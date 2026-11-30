ADR-079: My reviews lists requirements waiting for a decision, built from existing reads

Status: Accepted

Context: The "Reviews" link in the main sidebar opened a placeholder ("My reviews"). A client
reviewer signing off a milestone (US-48, Jira SPEC-65) had to open each project's requirement
list to find what still needed a decision. The requirement list already says, per requirement,
whether it has a decision, whether its criteria changed after it (ADR-051), and whether the
requirement or its evidence changed since (`outdated`), along with Evidence complete (ADR-057).

Decision: `/reviews` lists, across the user's projects, the active requirements of active
projects where the user's role records decisions (Owner, Admin, Member, Reviewer; ADR-058), that
have no decision yet, whose criteria changed after the latest decision, or that changed since it.
A requirement whose latest decision is current is not listed, whatever the decision was, so "more
evidence requested" waits on the team, not the reviewer, until something changes. Those with
Evidence complete come first, then the least recently changed, then by title; the page groups
them by project in that order and reuses the requirement rows of the project list, each opening
the requirement, where the decision is recorded. The web app builds the list
(`app/web/src/lib/review-queue.ts`) from `GET /projects` and each reviewable project's `GET
/projects/{id}/requirements`; no endpoint, table, or migration is added. A project whose
requirements can't be read is named and the rest still show; an Observer is told they don't
record decisions.

Consequences: The page makes one API read per reviewable project. The list doesn't say who is
expected to review: every member who can record decisions sees the same requirements, matching
how decisions work today. Rollback: restore the placeholder page.
