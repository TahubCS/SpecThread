ADR-078: The evidence thread includes every recorded event for a requirement

Status: Accepted

Context: The evidence thread (ADR-064) showed the requirement's creation, criteria versions,
evidence link changes, GitHub's events for linked work, and decisions. SpecThread also records
requirement changes (ADR-065), releases recorded for the project (ADR-066, ADR-069), verification
runs (ADR-070), follow-up link changes (ADR-052), and comment changes (ADR-059), but a reviewer
had to open the History page, the Releases tab, or the requirement page to find them. US-47 (Jira
SPEC-64) asks for all of them in the thread, because the MVP's success criteria ask that a
reviewer not have to search several places.

Decision: `buildThread` (app/web/src/lib/thread.ts) also lists, from the API reads those pages
already make, with no new endpoint, table, or migration:
- requirement changes in the History page's words (edits naming what changed, archive, restore,
  milestone set or cleared); the record's "created" entry is skipped, since the thread already
  shows the creation from the requirement itself;
- each release recorded for the project that includes the requirement, at the time it was
  recorded, by the member who recorded it, with its environment, deployment date, and the linked
  changes it includes, linking to the release's page;
- each verification run when it was requested, by its member, and when GitHub finished it, with
  its result in the check wording ("Check passed", "Check failed") and a link to its log; a run
  not yet finished shows only its request and is counted under the thread;
- each follow-up link added or removed, linking to the other requirement;
- each comment or reply posted, edited, or deleted, by who did it, linking to the requirement's
  comments, never with the comment's text, as on the History page and audit trail.
Each has its own marker. On the page, each of these sources and the earlier link history and
criteria versions is read on its own: when one fails for any reason, the rest of the thread
shows and a notice names the part that is missing.

Consequences: The page makes twelve API reads instead of seven. As with GitHub's events, a
recorded release is listed by the links as they are now: the API works out a release's
requirements from the changes still linked, so a release whose only linked change was later
unlinked or moved no longer shows on this requirement's thread (it still shows on the Releases
tab). The API lists at most the newest 50 verification runs, so a requirement with more says
that only the newest 50 are shown. The page's note says both. The thread shows comment
activity but not comment text, so a reviewer reads the discussion on the requirement page. A
recorded release is placed by when it was recorded, not its deployment date, which has no time
of day. Rollback: revert the web change; nothing is stored.
