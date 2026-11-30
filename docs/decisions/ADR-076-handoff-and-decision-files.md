ADR-076: Each task's handoff and each new decision is its own file

Status: Accepted

Context: Every task branch rewrote the top of docs/HANDOFF.md (its "Current task" entry) and
appended an ADR to the end of docs/DECISIONS.md. Two open branches therefore always conflicted
in both files, so each merge to `main` left every other open pull request unmergeable until
someone merged `main` into it and resolved the conflicts by hand (eight pull requests in
November 2026, merged one at a time). HANDOFF.md had also grown to about 3,000 lines, roughly
27,000 tokens of every agent's required reading (docs/contextmap.md), most of it finished work.

Decision: docs/HANDOFF.md keeps only the shared project state, the open risks, and the handoff
format. Each task writes its handoff to its own file,
`docs/handoff/YYYY-MM-DD-<branch name without feature/>.md`, and never edits another task's
file. The earlier entries moved unchanged to docs/handoff/archive/2026-09-19-to-2026-11-29.md.
From ADR-076 on, each decision is its own file, `docs/decisions/ADR-NNN-<short-title>.md`, in
the existing form; docs/DECISIONS.md keeps ADR-001 to ADR-075 and its rules and takes no new
entries. tests/api/docs.spec.ts checks that ADR numbers are unique, that each decision file's
name matches its title line, that DECISIONS.md takes nothing above ADR-075, that HANDOFF.md
holds no task entry, and that each task handoff has a title and a next step.

Consequences: Branches no longer conflict over the handoff or the decision log, except when
they change the shared state. Two branches can still pick the same ADR number; the test fails
on whichever reaches `main` second (after it merges `main`), and that branch renumbers. Reading
the current state takes one short file plus the newest few handoffs. The F8 branches opened
before this change (ADR-071 to ADR-075) keep their ADRs in DECISIONS.md; each moves its
"Current task" entry into its own handoff file when it merges `main`. Rollback: move the archive
and the task files back into HANDOFF.md, newest first, and delete the test.
