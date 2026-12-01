# Shared handoff

This file holds the shared project state and the handoff format. Each task's own handoff is a
separate file in docs/handoff/, so parallel branches never edit the same lines (ADR-076). Earlier
handoffs, newest first, are in docs/handoff/archive/2026-09-19-to-2026-11-29.md.

## Shared project state (2026-11-30)

- `main` holds the MVP in docs/PROJECT.md: teams and roles, projects, requirements with versioned
  acceptance criteria, documents, milestones, follow-ups, comments, GitHub repository connection,
  linked issues, pull requests, commits, checks, and releases, link suggestions and moves, the
  Evidence complete rule (ADR-057, ADR-069), recorded releases (ADR-066), the evidence thread
  (ADR-064, ADR-078), review decisions, the requirement change record and project audit trail (ADR-065),
  the project evidence summary (ADR-067), plain-language explanations (US-17), the PDF export
  (ADR-068), and the predefined verification (ADR-070).
- Jira: epics F1 to F7 are Done. F8, personal settings, help, and getting started (SPEC-52 to
  SPEC-63), is in progress: project settings point to the team (US-46, ADR-071), signed-in
  sessions (US-41, ADR-072), the integrations overview (US-42, ADR-073), the getting started
  checklist (US-44, ADR-074), Preferences (US-37, ADR-075), Help (US-36, ADR-079), and the comment
  email setting (US-39, ADR-080) are merged. Project Settings history (US-45, ADR-091) sits alongside
  the project audit trail and Inbox. Accessibility, theme, and Your data are the remaining F8
  stories. The Kanban board (SPEC-36 to SPEC-43) belongs to a teammate.
- Every merge to `main` runs CI, which applies pending migrations and deploys the API
  (ADR-044). Apply nothing to Supabase by hand.
- The GitHub App has "Actions: Read and write" (ADR-070), accepted on its installations
  (2026-11-30).
- GitHub webhooks are live in production (ADR-086, 2026-12-01): the GitHub App's webhook is active
  for Issues, Pull request, Check run, Check suite, Release, and Workflow run, and Render's
  `GitHub__WebhookSecret` matches it; signed deliveries answer 202.

## Open risks and follow-ups

- Webhook refreshes wait in memory, so an API restart drops those already queued until the next
  delivery or a manual refresh. Deliveries that failed (timeout, downtime, server error) are asked
  for again at startup and every 15 minutes, for three days (ADR-093). Recorded releases are
  compared with new changes as they are linked or refreshed (ADR-095), and the requirement page's
  refresh runs in the background (ADR-096). Background refresh statuses and per-user rate limits
  (ADR-097) also live in memory, which assumes one API instance.
- A pull request lists its first 100 commits (ADR-034); a release comparison is refused above
  300 linked changes (ADR-066).
- Each user can turn comment emails off in Notification settings (ADR-080). Comment emails are
  sent individually; each member may post at most 10 comments a minute (ADR-097).
- Six pages still render `ScaffoldPage`: requirement templates, saved views, requirement
  dependencies, repository sync status, and the F8 settings pages Accessibility and Your data.
  Placeholders that duplicated finished pages were removed (ADR-092).
- Post-deploy checks named in earlier handoffs that this file can't confirm: the Grafana
  service-health dashboard import and uptime checks (2026-11-25), the visitor-IP hashing
  variable on Vercel (2026-11-25), and one end-to-end verification run on a real repository
  (ADR-070).

## How to write a handoff

Every task branch adds one file, `docs/handoff/YYYY-MM-DD-<branch name without feature/>.md`,
dated the day the branch starts, and keeps it current while it works. Do not edit another
task's file. Update this file only when the shared project state above changes.

A task's file starts with `# <task name>` and has these fields (AGENTS.md):

- Task and branch: the Jira key, if any, and the branch.
- Completed work.
- Changed files.
- Decisions and assumptions: link ADRs.
- Checks: each command and its result, and what was not run and why.
- Known issues and risks.
- Next step: exact.

A branch opened before 2026-11-30 that still adds a "Current task" entry to this file moves
that entry into its own file when it merges `main`: copy the entry to
`docs/handoff/<date>-<branch>.md` with its heading as the title, then keep this file as it is on
`main`.

## Decisions

New ADRs are files in docs/decisions/, one per decision (ADR-076). docs/DECISIONS.md keeps
ADR-001 to ADR-070, ADR-071 to ADR-075 from the F8 branches opened before this change, and the
rules for writing an ADR.
