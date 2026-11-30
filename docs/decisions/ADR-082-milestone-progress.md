ADR-082: Milestones show progress toward sign-off from the requirement list

Status: Accepted

Context: The project's Milestones page was a placeholder ("Group requirements into delivery
milestones"). Milestone and sprint labels already exist on requirements (ADR-053), and the
requirement list and PDF export filter by them, but a client signing off a contract milestone
(US-51, Jira SPEC-68) couldn't see which milestone was ready without filtering each one.

Decision: `/projects/{id}/milestones` lists each milestone label used on the project's active
requirements, in the project's order, then the requirements with no milestone. Each shows its
number of requirements, how many are Evidence complete (ADR-057), how many are Accepted (the
latest decision accepted what is there now, ADR-051), how many are waiting for a decision (none
yet, or the criteria, the requirement, or its evidence changed since), and one status: Accepted
when every requirement in it is Accepted; otherwise Ready for sign-off when every one is
Evidence complete; otherwise In progress. A milestone is never called accepted or done unless
every requirement is Accepted, and Ready for sign-off is evidence, not a decision. Each labelled
milestone links to the requirement list, the traceability matrix (ADR-080), and the PDF export
filtered to it. The web app builds it (`app/web/src/lib/milestone-progress.ts`) from the
requirement list and the milestone list; no endpoint, table, or migration is added. Milestones
are still set on each requirement's page; this page changes nothing.

Consequences: A milestone has no dates or description of its own; it is only the label on its
requirements. Archived requirements are not counted. Rollback: restore the placeholder page and
remove the overview link.
