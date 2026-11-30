ADR-090: Project insights are computed from the requirement list

Status: Accepted

Context: Before sprint review an instructor wants a team's pace: how far its requirements are
toward sign-off, how long decisions take, and how much work was added recently. The project's
Insights page was a placeholder (US-58, Jira SPEC-75).

Decision: `/projects/{id}/insights` computes everything in the web app (`lib/insights.ts`) from
`GET /projects/{id}/requirements`, so no endpoint, table, or migration is added. Over the active
requirements it shows the count and the share that is Evidence complete and Accepted; the median
days from creation to the current decision, over requirements whose latest decision is current;
for those waiting for a decision (ADR-083's rule), the median and longest days since their last
change; and the requirements created in each of the last 8 weeks, Monday to Sunday in the viewer's
time zone. Every member reads it; the project overview links to it.

Consequences: Only the current decision is known per requirement, so the page says "current
decisions came a median of ... after the requirement was created" rather than claiming a first-
decision time; earlier decisions and archived requirements aren't counted. Waiting time is
measured from the last change, which for a requirement changed after its decision is when it
started waiting again. Rollback: restore the placeholder and remove the overview link.
