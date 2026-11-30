ADR-087: Unlinked GitHub activity lists recent work no requirement traces

Status: Accepted

Context: SpecThread showed only what someone had already linked. An issue or pull request nobody
linked stayed invisible, so work done outside the requirements slipped through unnoticed. The
project's Unlinked activity page was a placeholder (US-54, Jira SPEC-71).

Decision: `GET /projects/{projectId}/repository/unlinked` (any member) reads one page of GitHub's
issue search for the connected repository, sorted by most recently updated (`repo:owner/name`,
`sort=updated`, at most 50), and returns those items that no active requirement of the project
links by number, newest first, with `checked`, the number GitHub returned. Items linked only by
archived requirements count as unlinked. Each item has its number, kind, title, state (merged for
a merged pull request), author, link, and GitHub's updated time. Nothing is stored, and the GitHub
answer is validated as the title search's is (ADR-054). Without a repository the endpoint answers
409, and GitHub failures map as elsewhere (409 uninstalled, 502, 503).

The page `/projects/{id}/repository/unlinked` shows the list and, for Owners, Admins, and
Members of an active project, a form on each item to link it to an active requirement. The form
calls the existing `POST /requirements/{id}/evidence`, so linking keeps its rules, checks, and
audit entry (ADR-033, ADR-065). Observers, Reviewers, and archived projects only read. The project
overview links to the page when a repository is connected.

Consequences: Each visit makes one GitHub search call, which counts toward GitHub's search rate
limit for the installation (30 a minute); the page reads it on demand and doesn't cache. Only the
50 most recently updated items are checked, so older unlinked work isn't listed. Commits and
releases aren't listed, since GitHub's issue search covers only issues and pull requests.
Rollback: restore the placeholder page and remove the endpoint; nothing to migrate.
