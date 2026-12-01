ADR-094: A verification run GitHub never lists ends after 30 minutes, and archived requirements can't refresh runs

Status: Accepted. Changes ADR-070.

Context: ADR-070 lets a requirement have one unfinished verification run at a time, and finds the
run on GitHub by the `specthread_run` input in its run name. Its consequences admit that a workflow
without that input "can be started but never found", but such a run stayed `requested` forever,
so nobody could start another run for that requirement, and only a database edit freed it. The
same happens when GitHub accepts the dispatch but the run is deleted before SpecThread reads it.
Separately, refreshing a requirement's runs was the only GitHub refresh that still wrote to an
archived requirement or project; refreshing its evidence answers 409 (ADR-050, ADR-054). The
product owner chose the 30-minute window and reusing the existing result (2026-12-01).

Decision: When a refresh, manual or from a `workflow_run` delivery (ADR-086), doesn't find a run
that is still `requested` and was requested at least 30 minutes earlier, the run becomes
`completed` with result `not_started`, finished at that check. A new run can then be started. The
requirement page and the run's page say "GitHub never showed this run" and point at the run name;
the web app recognizes such a run as `not_started` with no GitHub link, no start time, and a finish
at least 30 minutes after the request. A run GitHub refused at dispatch keeps ending at once with
the reason shown when it was started. A run GitHub has listed (`running`) is unaffected. `POST
/requirements/{id}/verification-runs/refresh` answers 409 for an archived requirement or project,
as the evidence refresh does; webhook deliveries already skip them.

Consequences: No migration: `not_started` is an existing result. A run that GitHub lists more than
30 minutes after dispatch (a very busy runner queue) is given up on even though it later runs; its
result is not recorded, and starting a new run records the new one. Until someone refreshes, a
stale run still blocks a new start, and the 409 message asks for a refresh first. A run that was
`running` and then disappeared from GitHub still stays `running`. Rollback: remove the expiry branch
and the archived check; runs already ended this way stay `not_started`.
