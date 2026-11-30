ADR-083: A requirement's author can't accept it

Status: Accepted. Supersedes the part of ADR-058 that let authors accept their own requirements.

Context: ADR-058 let a requirement's author record any decision on it, so one person could write a
requirement and accept it alone, which the shared project state listed as an open risk. The
product owner decided on 2026-11-30 (US-52, Jira SPEC-69) that acceptance must come from someone
other than the author, so that "Accepted" always means a second person checked the evidence.

Decision: `POST /requirements/{id}/reviews` refuses an "accepted" decision from the requirement's
creator with 403 and "You wrote this requirement, so another member has to accept it. You can
still reject it or ask for more evidence." The author may still reject it or request more
evidence, as ADR-058 allows. The check runs after the archive check, in the same locked
transaction as the rest of the decision. The requirement page doesn't offer Accept to its author
and says why. Every other reviewer is unchanged, and decisions recorded before this change are
kept as they are. "Author" is the requirement's creator; editing a requirement doesn't make
someone its author.

Consequences: A one-person team can't accept its own requirements; a teammate (a Member,
Reviewer, Admin, or Owner) has to. My reviews still lists a requirement for its author, who can
reject it or ask for more. No migration. Rollback: remove the check and restore Accept for the
author.
