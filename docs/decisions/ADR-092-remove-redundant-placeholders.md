ADR-092: Remove placeholder routes that duplicate finished pages

Status: Accepted

Context: The route scaffold (ADR-018, ADR-019) reserved URLs for pages before they were built.
Several reserved pages never got their own content because the work landed elsewhere, so they
stayed placeholders that no real page links to: they only added dead ends to the scaffold
navigation and kept the placeholder count high (product owner request, 2026-12-01).

Decision: Remove nine placeholder pages and their entries in `lib/scaffold-routes.ts`:
- `/projects/{id}/activity`: the project audit trail (`/audit`, ADR-065) shows the same changes.
- `/projects/{id}/coverage`: the overview's evidence counts, the requirement list's evidence
  filters (ADR-067), and the traceability matrix (ADR-081) cover missing evidence and checks.
- `/projects/{id}/repository`: Repository settings shows the connected repository, and Unlinked
  activity (ADR-087) shows its recent work.
- `/projects/{id}/requirements/{id}/checks`, `/commits`, `/evidence/new`, `/review`,
  `/suggestions`, and `/verification`: the requirement page already shows each as a section
  (linking, checks, and commits in the evidence panel, suggestions, the review panel, and the
  verification runs).

Placeholders for work that doesn't exist yet stay: requirement templates, saved views,
requirement dependencies, repository sync status, and the F8 settings pages Accessibility and
Your data.

Consequences: The removed URLs answer the not-found page; nothing linked to them. The scaffold
test keeps checking that every remaining placeholder is in the route catalog. Rollback: restore
the page files and catalog entries; nothing is stored.
