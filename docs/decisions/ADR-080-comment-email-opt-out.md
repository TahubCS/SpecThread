ADR-080: Each user can turn comment emails off, and the old Inbox address opens Notification settings

Status: Accepted

Context: ADR-059 emails the people following a requirement's discussion about every new comment
and reply, with no per-user opt-out. US-39 (SPEC-56) asks that an instructor following several
teams can stop those emails and still read discussions in the app. Notification settings and
the Inbox (`/notifications`) were scaffold placeholders, and there is no in-app inbox. The product
owner chose (2026-11-29) one global switch rather than per-project or per-team choices, and
removing the Inbox.

Decision: Migration NotificationSettings adds `notification_settings` (user_id primary key with a
cascading foreign key to the user, comment_emails, updated_at; RLS on, no anon/authenticated
grants). A user with no row gets comment emails. `GET /me/notification-settings` reads and
`PUT /me/notification-settings` saves `{ commentEmails }` for the caller only, as one upsert; a
missing value is 400 with a field error. `GET /projects/{id}/members` adds `commentEmails` to each
member, and the web server action that sends comment emails leaves out members for whom it is
false, whatever their role, project, or part in the discussion. Who else is emailed, and the
comment itself, don't change. The web treats a member list without the field (an API from before
this change) as everyone wanting emails, as before. Notification settings shows one switch,
"Email me about comments on requirements", on by default, saved with a button; a failed save
keeps the choice, and a failed read shows the error page instead of the default. `/notifications`
permanently redirects to `/settings/notifications`, and the Inbox links in the workspace sidebar
and top bars are removed.

ADR-084 replaces the redirect with an activity inbox. The email preference stays at
`/settings/notifications`.

Consequences: Members can see in the project member list who turned comment emails off; the list
already shows their names and email addresses to the same people. The setting covers comment and
reply emails only, the only emails SpecThread sends to members besides account and invitation
emails, which can't be turned off. A user who turns emails off learns of new comments only by
visiting the requirement. Rolling back the migration drops the table, so everyone gets comment
emails again; the API that reads it must be rolled back first.
