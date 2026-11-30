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

A recorded release also stays on the thread of a requirement whose included change was since
removed or moved away, saying "Included #9, since unlinked from this requirement". For that, the
release response gains `formerRequirements`: requirements a change was linked to when the release
was found to include it, named from the link history (removed and moved-out events keep the
change's ID, label, and title). A refresh keeps the answer for an included change that has since
been removed, so the history survives it; a moved change is still linked and is compared again.
Former requirements never count toward Evidence complete and aren't listed on the Releases tab.

Consequences: The page makes twelve API reads instead of seven. Listing a release reads the link
history of its included changes. `compared` counts the removed changes a refresh kept. The API
lists at most the newest 50 verification runs, so a requirement with more says that only the
newest 50 are shown. A recorded release is placed by when it was recorded, not its deployment
date, which has no time of day. Rollback: revert the web change and the API change; the only
stored difference is the removed changes a refresh kept in a release's comparison, which the
previous API ignores.
