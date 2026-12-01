import { expect, test } from "@playwright/test";
import { buildInbox, inboxArea, INBOX_MAX } from "../../app/web/src/lib/inbox";
import type { Project } from "../../app/web/src/lib/projects";
import type { AuditEntry } from "../../app/web/src/lib/requirement-events";

// The inbox (US-50) merges project audit trails, so it is checked without a browser.

const project = (id: string, archivedAt: string | null = null): Project =>
  ({ id, name: id, ownerUserId: "me", createdAt: "2026-09-01T00:00:00Z", archivedAt, teamId: "t1", teamName: "Acme", teamRole: "member" });
const entry = (id: string, area: Exclude<AuditEntry["area"], "project_settings">, actor: string, occurredAt: string): AuditEntry => ({
  id, requirementId: "r1", requirementTitle: "Guest pays", area, action: area === "comment" ? "created" : "added", actor, occurredAt,
  version: null, changes: null, milestone: null, label: null, title: null, otherRequirementTitle: null,
});

test("the inbox merges other people's changes across active projects, newest first, and filters one kind", () => {
  const trails = [
    { project: project("a"), entries: [entry("a2", "decision", "robert", "2026-09-03T00:00:00Z"), entry("a1", "comment", "me", "2026-09-04T00:00:00Z")] },
    { project: project("b"), entries: [entry("b1", "comment", "angela", "2026-09-05T00:00:00Z"), entry("b0", "evidence", "ada", "2026-09-01T00:00:00Z")] },
    { project: project("old", "2026-09-02T00:00:00Z"), entries: [entry("o1", "decision", "robert", "2026-09-06T00:00:00Z")] },
  ];
  const all = buildInbox(trails, "me");
  expect(all.items.map(item => [item.project.id, item.entry.id])).toEqual([["b", "b1"], ["a", "a2"], ["b", "b0"]]);
  expect(all.more).toBe(false);
  expect(buildInbox(trails, "me", "decision").items.map(item => item.entry.id)).toEqual(["a2"]);
  expect(buildInbox([], "me")).toEqual({ items: [], more: false });
});

test("the inbox keeps the newest changes up to its limit and says more exist", () => {
  const entries = Array.from({ length: INBOX_MAX + 5 }, (_, index) =>
    entry(`e${index}`, "evidence", "ada", new Date(Date.UTC(2026, 8, 1) + index * 60_000).toISOString()));
  const { items, more } = buildInbox([{ project: project("a"), entries }], "me");
  expect(items).toHaveLength(INBOX_MAX);
  expect(items[0].entry.id).toBe(`e${INBOX_MAX + 4}`);
  expect(more).toBe(true);
});

test("only the audit trail's areas are accepted as a filter", () => {
  for (const area of ["requirement", "evidence", "decision", "follow_up", "comment", "project_settings"]) expect(inboxArea(area)).toBe(area);
  for (const value of [undefined, "", "everything", ["comment"]]) expect(inboxArea(value)).toBeNull();
});
