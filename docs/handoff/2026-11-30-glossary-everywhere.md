# Plain-language explanations on the thread, releases, and PDF

- Task and branch: `feature/glossary-everywhere`, from `main` at `06c598d`. No Jira story (an
  engineering follow-up of US-17, SPEC-25, asked for by the product owner).
- Completed work: the folded "What do these words mean?" glossary (US-17) now also appears on the
  evidence thread, the Releases tab, and each release's page. The PDF export ends with a "What
  these words mean" section built from the same glossary (app/web/src/lib/glossary.ts), so a
  reader who won't sign in gets the same explanations. The PDF's note on Evidence complete now
  says a linked or recorded release counts, as the rule does since ADR-069.
- Changed files: the evidence thread page, the Releases and release pages,
  `app/web/src/lib/project-export.ts`; tests `tests/api/project-export.spec.ts`,
  `tests/e2e/thread.spec.ts`, `tests/e2e/releases.spec.ts`; this file.
- Decisions and assumptions: no new ADR; the glossary text stays in one place (PROJECT.md,
  "Evidence and verification language"). No migration or variable.
- Checks (2026-11-30, local): `npm run lint`, `npm run typecheck`, and
  `dotnet format app/api --verify-no-changes` passed; full `npm test`: 509 passed.
- Known issues and risks: the glossary section can add a page to a short export (the sample
  export in tests/api/project-export.spec.ts now has two).
- Next step: review and PR; then the complete evidence thread.
