import { expect, test } from "@playwright/test";
import type { RequirementSummary } from "../../app/web/src/lib/projects";
import { itemLabel, linkTargets, parseUnlinkedActivity, unlinkedSummary } from "../../app/web/src/lib/unlinked";

// Unlinked GitHub activity (US-54, ADR-087): validating the API's answer and the page's wording.
const valid = {
  repository: "acme/web", checked: 3,
  items: [
    { number: 7, kind: "pull_request", title: "Refactor cart", state: "open", author: "grace", url: "https://github.com/acme/web/pull/7", updatedAt: "2026-09-09T10:00:00+00:00" },
    { number: 4, kind: "issue", title: "Guests cannot pay", state: "closed", author: null, url: "https://github.com/acme/web/issues/4", updatedAt: null },
  ],
};

test("parses unlinked activity and refuses answers that don't match", () => {
  expect(parseUnlinkedActivity(valid)).toEqual(valid);
  const item = valid.items[0];
  for (const [label, body] of [
    ["not an object", null],
    ["repository without owner", { ...valid, repository: "web" }],
    ["negative count", { ...valid, checked: -1 }],
    ["more items than checked", { ...valid, checked: 1 }],
    ["items missing", { repository: "acme/web", checked: 0 }],
    ["number as text", { ...valid, items: [{ ...item, number: "7" }] }],
    ["unknown kind", { ...valid, items: [{ ...item, kind: "commit" }] }],
    ["unknown state", { ...valid, items: [{ ...item, state: "draft" }] }],
    ["link off GitHub", { ...valid, items: [{ ...item, url: "https://evil.example/pull/7" }] }],
    ["bad date", { ...valid, items: [{ ...item, updatedAt: "soon" }] }],
    ["author as number", { ...valid, items: [{ ...item, author: 3 }] }],
  ] as const) {
    expect(() => parseUnlinkedActivity(body), label).toThrow("The API returned unexpected unlinked activity.");
  }
});

test("offers active requirements by title and words the summary for any count", () => {
  const requirement = (id: string, title: string, archivedAt: string | null = null) => ({ id, title, archivedAt }) as RequirementSummary;
  expect(linkTargets([requirement("b", "Saved carts"), requirement("c", "Old", "2026-09-01T00:00:00Z"), requirement("a", "Guest checkout")])
    .map(target => target.title)).toEqual(["Guest checkout", "Saved carts"]);

  const items = (count: number) => parseUnlinkedActivity(valid).items.slice(0, count);
  expect(unlinkedSummary({ checked: 0, items: [] })).toBe("GitHub lists no issues or pull requests in this repository yet.");
  expect(unlinkedSummary({ checked: 1, items: [] })).toBe("The one issue or pull request GitHub lists is linked to a requirement.");
  expect(unlinkedSummary({ checked: 1, items: items(1) })).toBe("The one issue or pull request GitHub lists is not linked to any active requirement.");
  expect(unlinkedSummary({ checked: 50, items: [] })).toBe("All 50 most recently updated issues and pull requests are linked to a requirement.");
  expect(unlinkedSummary({ checked: 50, items: items(1) })).toBe("1 of the 50 most recently updated issues and pull requests is not linked to any active requirement.");
  expect(unlinkedSummary({ checked: 50, items: items(2) })).toBe("2 of the 50 most recently updated issues and pull requests are not linked to any active requirement.");
  expect(itemLabel({ kind: "pull_request", number: 7 })).toBe("Pull request #7");
  expect(itemLabel({ kind: "issue", number: 4 })).toBe("Issue #4");
});
