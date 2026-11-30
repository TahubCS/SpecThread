ADR-081: The traceability matrix is a read-only table built from the requirement list

Status: Accepted

Context: The project's "Traceability matrix" page was a placeholder ("Compare requirements,
criteria, evidence, and reviews"). The project overview counts requirements by evidence status
(ADR-067, US-18) and each row names what it is missing, but an instructor checking a team before
sprint review (US-49, Jira SPEC-66) had no single grid of every requirement against every part
of the evidence rule and its decision. The requirement list already carries, per requirement, its
milestone, criteria version, Evidence complete and its missing parts (ADR-057), and its latest
decision with whether it is outdated (ADR-051).

Decision: `/projects/{id}/matrix` shows one table of the project's active requirements, a row
each, with columns for milestone, criteria version, the four parts of the Evidence complete rule
(issue, merged pull request, checks passed, release), Evidence complete, and the latest decision
in the requirement list's words. Each evidence cell says Met or Missing with an icon, or Not
available when the API sent no evidence status, so nothing is claimed missing that wasn't
checked. It takes the requirement list's `?milestone=` filter. The web app builds it
(`app/web/src/lib/traceability.ts`) from `GET /projects/{id}/requirements`; no endpoint, table,
or migration is added. The project overview links to it beside Evidence status. Every member,
Observers included, reads it; it changes nothing. The table scrolls inside its own focusable
frame at narrow widths.

Consequences: The matrix shows whether each part of the rule is met, not which items meet it;
each row opens the requirement for that. Archived requirements are not shown. Rollback: restore
the placeholder page and remove the overview link.
