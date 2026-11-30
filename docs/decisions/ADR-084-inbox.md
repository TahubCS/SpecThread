ADR-084: The inbox merges other people's changes from the project audit trails

Status: Accepted

Context: ADR-080 redirected the placeholder Inbox to Notification settings. A tech lead following
several projects (US-50, Jira SPEC-67) had to open each
project's audit trail to see new decisions, links, edits, follow-ups, and comments. Every
project already keeps that audit trail (ADR-065), readable by every member, with who made each
change and when, and never with comment text.

Decision: `/notifications`, titled Inbox, merges the audit trails of the user's active projects:
other people's changes only, newest first, at most 100, worded as on the audit trail, each with
its project, who made it, and when, and opening its requirement. `?area=` limits it to one kind
of change (requirement, evidence, decision, follow-up, comment). The web app builds it
(`app/web/src/lib/inbox.ts`) from `GET /projects` and each active project's `GET
/projects/{id}/audit` and `GET /projects/{id}/members`; no endpoint, table, or migration is
added. A project whose trail can't be read is named and the rest still show.
The workspace sidebar and header bell open Inbox. The comment email preference remains at
`/settings/notifications`, available from the Settings sidebar.

Consequences: Nothing is stored about what the user has seen, so there is no unread count or
"mark as read"; that would need a table and is left until it is asked for. Each project's trail is
its newest 200 changes, so with many busy projects older changes may be missing even under the
100 shown. The page makes two API reads per active project. Changes to teams, memberships, and
project settings are not in the audit trail and so not in the inbox. Rollback: restore the
redirect and remove the Inbox links introduced here.
