ADR-089: A project lists its verification runs across requirements

Status: Accepted

Context: Verification runs are recorded per requirement (ADR-070), so seeing which automated
checks ran in a project, and which failed, meant opening every requirement. The project's
Verification and Verification run pages were placeholders (US-56, Jira SPEC-73).

Decision: Two read-only endpoints, for any member of the project:
`GET /projects/{projectId}/verification/runs` returns the project's newest runs across all its
requirements, archived ones included, newest first by request time, at most 100, with `more`
saying whether older runs exist; `GET /projects/{projectId}/verification/runs/{runId}` returns one
run of that project. Each item is the run as `GET /requirements/{id}/verification-runs` returns
it, plus its requirement's title and whether that requirement is archived. Nothing is read from
GitHub; runs are still started and refreshed per requirement (ADR-070, ADR-086).

`/projects/{id}/verification` shows the configured workflow and branch (or how to set them up),
counts the listed runs as Check passed, Check failed, Requested or running, and Other outcomes,
and lists them with their requirement, outcome in the product's words, branch, who started
them, and when. `/projects/{id}/verification/{runId}` shows one run's requirement, workflow,
branch, starter, request, start, completion, and last-checked times, and its GitHub logs. The
project overview links to the list.

Consequences: Counts cover only the listed runs, so with more than 100 they describe the newest
100, and the page says older runs aren't shown. A run's starter is named from the current members;
someone who left the team reads "A former member". Rollback: remove the two endpoints and restore
the placeholders; nothing to migrate.
