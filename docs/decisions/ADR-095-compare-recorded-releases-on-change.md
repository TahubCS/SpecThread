ADR-095: Recorded releases are compared with new changes as they are linked or refreshed

Status: Accepted. Changes ADR-066 and ADR-086.

Context: A release recorded on the Releases tab (ADR-066) stores which of the project's linked
commits and merged pull requests its history includes, and that answer also meets the release
part of Evidence complete (ADR-069). It was computed only when the release was recorded and when
someone pressed its "Compare again". The usual order of work is to record a release and then link
or merge more pull requests, so Evidence complete showed "release missing" for shipped work until
someone remembered the release page. Webhooks (ADR-086) refresh linked evidence on their own but
explicitly left recorded releases alone. The product owner chose to compare incrementally on
change (2026-12-01).

Decision: After a link is saved, a suggestion confirmed, or a requirement's links refreshed (by hand
or by the webhook worker), the API looks for linked commits and merged pull requests of the project's
connected repository that a recorded release of that repository has no answer for: a change linked
since, or a pull request that has merged since (an unmerged pull request has no commit to compare).
It asks GitHub once per release and commit whether the release's history includes it, then, with
that release row locked (`FOR UPDATE`), adds only the missing answers and sets `comparedAt` to now.
Answers already recorded, including those for changes since unlinked (ADR-078), are left as they
are. Moving a link keeps its ID, so it needs no new answer. If GitHub fails, or more than 300
questions would be asked, nothing is added: the failure is logged by its kind only, the link or
refresh that triggered it still succeeds, and the next link or refresh asks again. "Compare again"
still asks about every linked change.

Consequences: A merged pull request in an already recorded release meets the release part of
Evidence complete after the next refresh, which a webhook delivery now triggers. Links and refreshes
in a project with recorded releases make a few extra GitHub calls, only for changes not yet
compared. `compared` can grow between full comparisons. A full "Compare again" that read GitHub just
before an incremental answer was saved can overwrite it; the next link or refresh adds it again.
No migration. Rollback: remove the calls to `CompareNewChangesAsync`; recorded answers stay.
