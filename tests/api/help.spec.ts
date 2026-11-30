import { expect, test } from "@playwright/test";
import { GLOSSARY, GLOSSARY_ORDER } from "../../app/web/src/lib/glossary";
import { findArticle, HELP_ARTICLES, searchArticles } from "../../app/web/src/lib/help-articles";

// US-36 (ADR-076): the help articles' content and search, without a browser.

test("the agreed articles exist, each with a readable address, a summary, and sections", () => {
  expect(HELP_ARTICLES.map(article => article.slug)).toEqual([
    "getting-started", "writing-requirements", "linking-evidence", "evidence-complete", "reviewing", "team-roles", "releases", "glossary",
  ]);
  for (const article of HELP_ARTICLES) {
    expect(article.slug, article.slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(article.summary.length, article.slug).toBeGreaterThan(20);
    expect(article.sections.length, article.slug).toBeGreaterThan(0);
    for (const section of article.sections) expect(section.paragraphs.length, `${article.slug}: ${section.heading}`).toBeGreaterThan(0);
  }
  expect(findArticle("releases")?.title).toBe("Releases and deployments");
  expect(findArticle("example-article")).toBeUndefined();
  expect(findArticle("")).toBeUndefined();
});

test("articles never claim proof, use the product's status labels, and link only to known pages", () => {
  const known = new Set(HELP_ARTICLES.map(article => `/help/${article.slug}`));
  for (const article of HELP_ARTICLES) {
    const text = [article.title, article.summary, ...article.sections.flatMap(section => [section.heading, ...section.paragraphs])].join(" ");
    expect(text, article.slug).not.toMatch(/\b(proven|proves|prove|verified|verify|verifies)\b/i);
    for (const link of article.related) {
      expect(link.href.startsWith("/help/") ? known.has(link.href) : ["/projects/new"].includes(link.href), `${article.slug} → ${link.href}`).toBe(true);
    }
  }
  const complete = findArticle("evidence-complete")!.sections.flatMap(section => section.paragraphs).join(" ");
  expect(complete).toContain("Evidence complete");
  expect(complete).toContain("Accepted");
});

test("the Glossary article holds every glossary term in its own words", () => {
  const paragraphs = findArticle("glossary")!.sections.flatMap(section => section.paragraphs);
  expect(paragraphs).toEqual(GLOSSARY_ORDER.map(term => `${GLOSSARY[term].term}: ${GLOSSARY[term].text}`));
});

test("search matches every word in the title or summary, ignoring case and extra spaces", () => {
  expect(searchArticles("")).toHaveLength(HELP_ARTICLES.length);
  expect(searchArticles("   ")).toHaveLength(HELP_ARTICLES.length);
  expect(searchArticles("DEPLOY").map(article => article.slug)).toEqual(["releases"]);
  // "release" is also in the summary of Linking evidence, which lists releases among the things to link.
  expect(searchArticles("release").map(article => article.slug)).toEqual(["linking-evidence", "releases"]);
  expect(searchArticles("evidence complete").map(article => article.slug)).toEqual(["evidence-complete"]);
  expect(searchArticles("roles team").map(article => article.slug)).toEqual(["team-roles"]);
  expect(searchArticles("zebra")).toEqual([]);
});
