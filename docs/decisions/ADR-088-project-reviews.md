ADR-088: A project's Reviews page shows its review state for every member

Status: Accepted

Context: My reviews (ADR-083) lists what waits for the signed-in user's decision across projects,
and leaves out projects the user can't decide in. Before a review meeting, a tech lead or client
needs one project's whole picture: what still waits and how its decisions stand, whatever their
own role. The project's Reviews page was a placeholder (US-55, Jira SPEC-72).

Decision: `/projects/{id}/reviews` counts the project's active requirements by where their review
stands: Waiting for a decision, Accepted, More evidence requested, and Rejected. A requirement
waits when it has no decision, its criteria changed since the decision, or it or its evidence
changed since (`waitingReason`, ADR-083); otherwise it counts under its current decision, so each
active requirement is in exactly one count. Below, it lists the waiting ones in My reviews' order
(Evidence complete first, then the longest-waiting), each saying why it waits and opening its
requirement. The web app builds it (`waitingIn` and `decisionCounts` in `lib/review-queue.ts`)
from `GET /projects/{id}/requirements`; no endpoint, table, or migration is added. Every member
reads it; Observers and archived projects are told they can't record decisions. The project
overview links to it beside Milestones and the traceability matrix.

Consequences: Decisions are still recorded only on each requirement's page. Archived requirements
aren't counted. A requirement the reader wrote is listed like any other even though its author
can't accept it (ADR-085). Rollback: restore the placeholder and remove the overview link.
