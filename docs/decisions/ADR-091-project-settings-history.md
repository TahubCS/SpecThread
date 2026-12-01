ADR-091: Project settings changes are recorded in a read-only history

Status: Accepted

Context: US-45 (Jira SPEC-62) asks who changed a project's name, archive status, or GitHub
connection, and when. The project stores its creator and the current repository stores who
connected it. ADR-065's audit trail covers requirement activity. ADR-084's Inbox reads those
trails and previously excluded project settings changes.

Decision: `project_events` is an append-only product record, with restrictive project and user
foreign keys, RLS enabled, and browser-role grants revoked. The API inserts a row in the existing
team-locked transaction for project creation, a rename (old and new names), archive or restore,
and a GitHub repository connect or disconnect (repository name as recorded). Replacing a different
repository records both actions at the same time. A refused write or a no-op rename, archive,
restore, or disconnect records nothing. The migration backfills each project's creation and current
repository connection from their stored timestamps and actors.

Any current team member can read all records newest first via `GET /projects/{id}/settings/history`
and `/projects/{id}/settings/audit`, including for archived projects. The actor's current display
name remains visible in project settings records after they leave the team. The same rows join the
newest 200 entries in the project audit trail under `project_settings`. These entries have no
requirement, link to Settings history, and appear in Inbox under Project settings using its
existing other-people and active-project rules. This supersedes ADR-084's exclusion of project
settings. Team and membership changes remain outside the project audit trail.

Consequences: Older renames, archive changes, and former connections could not be reconstructed.
Changes made by the previous API between applying the migration and deploying the new API are
outside the record. The database owner retains the same access as for `requirement_events`
(ADR-065). Rollback drops only the project settings history after reverting the web and API.
