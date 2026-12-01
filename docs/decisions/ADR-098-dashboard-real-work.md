ADR-098: The dashboard shows the user's real work instead of sample requirements

Status: Accepted. Replaces the dashboard preview of ADR-020. Also retires the Team activity placeholder.

Context: ADR-020 put illustrative requirement rows on the dashboard, labeled as a preview, until
authorized project APIs existed, and said to replace them then. Those APIs have long existed, but
`/dashboard`, the default start page (ADR-075), still showed invented requirements and "Linked"
evidence to every signed-in user. Separately, `/teams/{id}/activity` was a "planned" placeholder
that nothing linked to. The product owner chose the dashboard's content (2026-12-01).

Decision: The dashboard is built only from data the user can already read elsewhere, through the
same loaders: the getting-started steps still open (ADR-074), shown until every step is done; the
requirements waiting for the user's decision (US-48, ADR-083), the first five with the count and
reasons; and the newest five changes other people made in their active projects (US-50, ADR-084).
Each section links to its full page (Welcome, My reviews, Inbox) and fails on its own: if its data
can't be read it says so with a "Try again" link, and the rest still shows. The "Your work"
heading and the New project button stay. The sample rows, their component, and their styles are
removed. `/teams/{id}/activity` now sends members to the Inbox, which lists the same kind of
changes; non-members still get the not-found page.

Consequences: The first page after sign-in no longer shows invented evidence. Opening the dashboard
reads each project's requirements and audit trail, as My reviews and Inbox do, so it costs as much as
opening both. No new API endpoint. ADR-020's other decisions (the shared shell, icons) stand. No
migration. Rollback: restore the preview component and page from version control.
