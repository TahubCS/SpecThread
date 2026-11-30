import type { RequirementSummary } from "./projects";

/** An issue or pull request of the connected repository that no active requirement links (US-54). */
export type UnlinkedItem = {
  number: number; kind: "issue" | "pull_request"; title: string; state: "open" | "closed" | "merged";
  author: string | null; url: string; updatedAt: string | null;
};

/** `checked` is how many recently updated items GitHub returned; `items` are those of them nothing links. */
export type UnlinkedActivity = { repository: string; checked: number; items: UnlinkedItem[] };

const unexpected = () => new Error("The API returned unexpected unlinked activity.");

/** Validates the API's answer for `GET /projects/{id}/repository/unlinked` (ADR-087). */
export function parseUnlinkedActivity(value: unknown): UnlinkedActivity {
  const body = value as Record<string, unknown> | null;
  if (typeof body !== "object" || body === null || typeof body.repository !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(body.repository) ||
      typeof body.checked !== "number" || !Number.isInteger(body.checked) || body.checked < 0 || !Array.isArray(body.items) ||
      body.items.length > body.checked) {
    throw unexpected();
  }
  const items = body.items.map((entry: unknown): UnlinkedItem => {
    const item = entry as Record<string, unknown> | null;
    if (typeof item !== "object" || item === null || typeof item.number !== "number" || !Number.isInteger(item.number) || item.number < 1 ||
        (item.kind !== "issue" && item.kind !== "pull_request") || typeof item.title !== "string" ||
        (item.state !== "open" && item.state !== "closed" && item.state !== "merged") ||
        (item.author !== null && typeof item.author !== "string") ||
        typeof item.url !== "string" || !item.url.startsWith("https://github.com/") ||
        (item.updatedAt !== null && (typeof item.updatedAt !== "string" || Number.isNaN(Date.parse(item.updatedAt))))) {
      throw unexpected();
    }
    return {
      number: item.number, kind: item.kind, title: item.title, state: item.state, author: item.author as string | null,
      url: item.url, updatedAt: item.updatedAt as string | null,
    };
  });
  return { repository: body.repository, checked: body.checked, items };
}

/** The requirements an item can be linked to: active ones, by title. */
export function linkTargets(requirements: RequirementSummary[]): RequirementSummary[] {
  return requirements.filter(requirement => requirement.archivedAt === null)
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** One line saying how much of the recent activity is unlinked. */
export function unlinkedSummary({ checked, items }: Pick<UnlinkedActivity, "checked" | "items">): string {
  if (checked === 0) return "GitHub lists no issues or pull requests in this repository yet.";
  if (checked === 1) {
    return items.length === 0
      ? "The one issue or pull request GitHub lists is linked to a requirement."
      : "The one issue or pull request GitHub lists is not linked to any active requirement.";
  }
  if (items.length === 0) return `All ${checked} most recently updated issues and pull requests are linked to a requirement.`;
  return `${items.length} of the ${checked} most recently updated issues and pull requests ${items.length === 1 ? "is" : "are"} not linked to any active requirement.`;
}

/** How an item reads in a list: "Pull request #7", "Issue #4". */
export const itemLabel = (item: Pick<UnlinkedItem, "kind" | "number">) => `${item.kind === "pull_request" ? "Pull request" : "Issue"} #${item.number}`;
