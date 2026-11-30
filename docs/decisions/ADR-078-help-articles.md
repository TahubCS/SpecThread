ADR-078: Help articles are static content in the web app, with the Glossary built from the US-17 glossary

Status: Accepted

Context: US-36 (Jira SPEC-53). The scaffold reserved `/help` and `/help/[article]`. The product owner
chose the first articles: getting started, writing requirements, linking evidence, Evidence
complete, reviewing, team roles, releases, and a glossary, with search on the index (2026-11-29).
US-17 (PR #39) already explains ten terms in `lib/glossary.ts`.

Decision: The articles live in `app/web/src/lib/help-articles.ts` as plain data (slug, title,
summary, sections of paragraphs, related links), so no Markdown or CMS dependency is added. The
Glossary article is generated from `lib/glossary.ts`, so each term is defined once. The index lists
every article and filters by title and summary as you type, every word matching, case-insensitive;
without JavaScript the full list still shows. Each article has a readable address (`/help/<slug>`),
is rendered at build time, and an unknown address answers 404. The text uses PROJECT.md's labels
and never says proven or verified (ADR-004); a test checks this. Like every page but the public
ones, Help needs a signed-in user (ADR-023).

Consequences: Changing an article means changing code and redeploying, which keeps the text
reviewed with the features it describes. Articles that describe a rule must be updated when the
rule changes (for example the Evidence complete rule, ADR-057 and ADR-069). Search covers titles and
summaries, not the article bodies.
