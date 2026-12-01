/** One commit of a pull request. `message` is the first line only. */
export type EvidenceCommit = { sha: string; message: string; author: string | null; date: string; url: string };

export const CHECK_RESULTS = ["passed", "failed", "running", "skipped", "cancelled", "neutral"] as const;

/**
 * One run of an automated check on a commit, as GitHub reported it. `kind` is a check run or an
 * older commit status. `url` is set only when the check has a page on GitHub itself. Every run is
 * kept, so a failure and its re-run are both listed; `superseded` marks a run that a later run of
 * the same check replaced (ADR-063). An older API sends neither `startedAt` nor `superseded`,
 * because it kept only the latest run of each check: those read as null and false.
 */
export type EvidenceCheck = {
  name: string; result: (typeof CHECK_RESULTS)[number]; url: string | null; startedAt: string | null; completedAt: string | null;
  kind: "check" | "status"; superseded: boolean;
};

/**
 * An issue, pull request, commit, or release linked to a requirement, as GitHub reported it when
 * last read (docs/API.md). Issues and pull requests have `number` and `state`; commits have
 * `sha`; releases have `tag`, and `contains` maps the ID of each linked commit or pull request
 * that was compared to whether the release's history includes it.
 * Pull requests and commits carry what changed; pull requests also list their commits. They
 * also carry the check results of the commit (for a pull request, its latest): `checks` is null
 * when GitHub would not let them be read. `source` says whether a person added the link or
 * confirmed a suggestion; `linkedBy` is that person either way.
 */
export type Evidence = {
  id: string;
  requirementId: string;
  kind: "issue" | "pull_request" | "commit" | "release";
  number: number | null;
  sha: string | null;
  tag: string | null;
  prerelease: boolean | null;
  contains: Record<string, boolean> | null;
  title: string;
  state: "open" | "closed" | "merged" | null;
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
  commitCount: number | null;
  commits: EvidenceCommit[] | null;
  checks: EvidenceCheck[] | null;
  checkCount: number | null;
  checksReadAt: string | null;
  source: "manual" | "suggested";
  author: string | null;
  url: string;
  repository: string;
  githubCreatedAt: string;
  githubUpdatedAt: string;
  githubClosedAt: string | null;
  linkedBy: string;
  linkedAt: string;
  refreshedAt: string;
};

export const EVIDENCE_REFERENCE_MAX = 300;

const isDate = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));
const isGitHubLink = (value: unknown): value is string => typeof value === "string" && value.startsWith("https://github.com/");
const isSha = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
const isCount = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);

function parseCommit(value: unknown): EvidenceCommit {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || !isSha(item.sha) || typeof item.message !== "string" ||
      (item.author !== null && typeof item.author !== "string") || !isDate(item.date) || !isGitHubLink(item.url)) {
    throw new Error("The API returned unexpected evidence.");
  }
  return { sha: item.sha, message: item.message, author: item.author, date: item.date, url: item.url };
}

function parseCheck(value: unknown): EvidenceCheck {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || typeof item.name !== "string" ||
      !CHECK_RESULTS.includes(item.result as EvidenceCheck["result"]) || (item.url !== null && !isGitHubLink(item.url)) ||
      (item.startedAt !== undefined && item.startedAt !== null && !isDate(item.startedAt)) ||
      (item.completedAt !== null && !isDate(item.completedAt)) || (item.kind !== "check" && item.kind !== "status") ||
      (item.superseded !== undefined && typeof item.superseded !== "boolean")) {
    throw new Error("The API returned unexpected evidence.");
  }
  return {
    name: item.name, result: item.result as EvidenceCheck["result"], url: item.url, startedAt: (item.startedAt as string | null | undefined) ?? null,
    completedAt: item.completedAt, kind: item.kind, superseded: item.superseded === true,
  };
}

/** Validates one evidence link from an API response. Throws when the shape is not the documented one. */
export function parseEvidence(value: unknown): Evidence {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || typeof item.id !== "string" || typeof item.requirementId !== "string" ||
      typeof item.title !== "string" || (item.author !== null && typeof item.author !== "string") || !isGitHubLink(item.url) ||
      typeof item.repository !== "string" || !isDate(item.githubCreatedAt) || !isDate(item.githubUpdatedAt) ||
      (item.githubClosedAt !== null && !isDate(item.githubClosedAt)) || !isCount(item.additions) || !isCount(item.deletions) ||
      !isCount(item.changedFiles) || !isCount(item.commitCount) || (item.commits !== null && !Array.isArray(item.commits)) ||
      (item.sha !== null && !isSha(item.sha)) || (item.checks !== null && !Array.isArray(item.checks)) || !isCount(item.checkCount) ||
      (item.checksReadAt !== null && !isDate(item.checksReadAt)) || (item.source !== "manual" && item.source !== "suggested") ||
      (item.tag !== null && typeof item.tag !== "string") || (item.prerelease !== null && typeof item.prerelease !== "boolean") ||
      (item.contains !== null && (typeof item.contains !== "object" || Array.isArray(item.contains) ||
        Object.values(item.contains as object).some(value => typeof value !== "boolean"))) ||
      typeof item.linkedBy !== "string" || !isDate(item.linkedAt) || !isDate(item.refreshedAt)) {
    throw new Error("The API returned unexpected evidence.");
  }
  // A commit is identified by its SHA; an issue or pull request by its number, and it has a state;
  // a release by its tag.
  const identity = item.kind === "commit"
    ? item.sha !== null && item.number === null && item.state === null && item.tag === null
    : item.kind === "release"
      ? typeof item.tag === "string" && item.tag.length > 0 && item.number === null && item.state === null
      : (item.kind === "issue" || item.kind === "pull_request") && typeof item.number === "number" && Number.isInteger(item.number) &&
        item.number > 0 && (item.state === "open" || item.state === "closed" || item.state === "merged") && item.tag === null;
  if (!identity) throw new Error("The API returned unexpected evidence.");
  return {
    id: item.id, requirementId: item.requirementId, kind: item.kind as Evidence["kind"], number: item.number as number | null,
    sha: item.sha, tag: item.tag, prerelease: item.prerelease, contains: item.contains as Record<string, boolean> | null,
    title: item.title, state: item.state as Evidence["state"], additions: item.additions, deletions: item.deletions,
    changedFiles: item.changedFiles, commitCount: item.commitCount,
    commits: item.commits === null ? null : (item.commits as unknown[]).map(parseCommit),
    checks: item.checks === null ? null : (item.checks as unknown[]).map(parseCheck),
    checkCount: item.checkCount, checksReadAt: item.checksReadAt, source: item.source,
    author: item.author, url: item.url, repository: item.repository, githubCreatedAt: item.githubCreatedAt,
    githubUpdatedAt: item.githubUpdatedAt, githubClosedAt: item.githubClosedAt, linkedBy: item.linkedBy, linkedAt: item.linkedAt,
    refreshedAt: item.refreshedAt,
  };
}

/** Validates an evidence list from an API response. Throws when it is not an array of evidence. */
export function parseEvidenceList(value: unknown): Evidence[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected evidence list.");
  return value.map(parseEvidence);
}

/** Returns the message for a trimmed issue or pull request reference, or null when the API should judge it. */
export function evidenceReferenceError(reference: string): string | null {
  if (!reference) return "Enter an issue or pull request number, a commit SHA, a release tag, or a GitHub link to one of them.";
  if (reference.length > EVIDENCE_REFERENCE_MAX) return `Use ${EVIDENCE_REFERENCE_MAX} characters or fewer.`;
  return null;
}

/** How an item is referred to in the list: "#42" for issues and pull requests, the tag for releases, a short SHA for commits. */
export function evidenceLabel(evidence: Pick<Evidence, "number" | "sha" | "tag">): string {
  if (evidence.number !== null) return `#${evidence.number}`;
  return evidence.tag ?? (evidence.sha ?? "").slice(0, 7);
}

export type ReleaseStatus = "included" | "not-included" | "not-merged" | "not-checked";

/**
 * Lists, for one release, every linked commit and pull request of the same repository with
 * whether the release's history includes it. "Included" means the commit is in that history; a
 * change that was later reverted is still in it. A pull request that is not merged cannot be in
 * a release. `summary` says how many are included, or null when there is nothing to compare.
 */
export function releaseContents(release: Evidence, evidence: Evidence[]): { summary: string | null; rows: { item: Evidence; status: ReleaseStatus }[] } {
  const rows = evidence
    .filter(item => (item.kind === "commit" || item.kind === "pull_request") && item.repository === release.repository)
    .map(item => {
      const checked = release.contains?.[item.id];
      const status: ReleaseStatus = item.kind === "pull_request" && item.state !== "merged" ? "not-merged"
        : checked === true ? "included" : checked === false ? "not-included" : "not-checked";
      return { item, status };
    });
  if (rows.length === 0) return { summary: null, rows };
  const included = rows.filter(row => row.status === "included").length;
  return { summary: `Contains ${included} of ${rows.length} linked ${rows.length === 1 ? "change" : "changes"}`, rows };
}

/** The tags of the linked releases whose history includes this commit or pull request, oldest release first. */
export function releasesContaining(item: Pick<Evidence, "id">, evidence: Evidence[]): string[] {
  return evidence.filter(other => other.kind === "release" && other.tag !== null && other.contains?.[item.id] === true).map(release => release.tag!);
}

/** Describes what changed in words, such as "+12 −3 in 2 files", or null when GitHub reported no counts. */
export function evidenceChanges(evidence: Pick<Evidence, "additions" | "deletions" | "changedFiles">): string | null {
  if (evidence.additions === null || evidence.deletions === null || evidence.changedFiles === null) return null;
  return `+${evidence.additions} −${evidence.deletions} in ${evidence.changedFiles === 1 ? "1 file" : `${evidence.changedFiles} files`}`;
}

/**
 * Describes a commit's or pull request's check results in words, such as "5 of 6 checks passed,
 * 1 failed, 2 earlier runs". The counts are of each check's newest run; runs a re-run replaced are
 * counted apart as earlier runs (ADR-063). Returns null for issues and releases, which have no
 * checks. "Passed" means only that a recorded automated check reported success.
 */
export function checkSummary(evidence: Pick<Evidence, "kind" | "checks" | "checkCount">): string | null {
  if (evidence.kind === "issue" || evidence.kind === "release") return null;
  if (evidence.checks === null) return "Check results could not be read";
  const current = evidence.checks.filter(check => !check.superseded);
  const earlier = evidence.checks.length - current.length;
  // Runs beyond the first 100 were not stored; they are counted as checks whose result is unknown.
  const total = current.length + Math.max(0, (evidence.checkCount ?? 0) - evidence.checks.length);
  if (total === 0) return "No checks ran";
  const count = (result: EvidenceCheck["result"]) => current.filter(check => check.result === result).length;
  const parts = [`${count("passed")} of ${total} ${total === 1 ? "check" : "checks"} passed`];
  if (count("failed")) parts.push(`${count("failed")} failed`);
  if (count("running")) parts.push(`${count("running")} running`);
  if (earlier) parts.push(earlier === 1 ? "1 earlier run" : `${earlier} earlier runs`);
  return parts.join(", ");
}

/**
 * The distinct authors of a requirement's linked commits and pull requests, including the
 * authors of the commits inside each linked pull request, in alphabetical order (US-19). An
 * author is a GitHub account, or the name written in a commit that matches no account. Nothing
 * is counted or ranked: the list says who worked on it, not how much.
 */
export function evidenceAuthors(evidence: Pick<Evidence, "kind" | "author" | "commits">[]): string[] {
  const authors = new Set<string>();
  for (const item of evidence) {
    if (item.kind !== "commit" && item.kind !== "pull_request") continue;
    if (item.author) authors.add(item.author);
    for (const commit of item.commits ?? []) if (commit.author) authors.add(commit.author);
  }
  return [...authors].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }) || a.localeCompare(b));
}

/**
 * The labels, such as "#9", of linked pull requests whose commits were not all read (GitHub lists
 * at most 100 per pull request, and a failed read lists none), so some of their authors may be
 * missing from `evidenceAuthors`.
 */
export function pullRequestsWithUnreadCommits(evidence: Pick<Evidence, "kind" | "number" | "commitCount" | "commits">[]): string[] {
  return evidence
    .filter(item => item.kind === "pull_request" && item.commitCount !== null && item.commitCount > (item.commits?.length ?? 0))
    .map(item => `#${item.number}`);
}

/** Reads the `detail` of a problem-details body, or null when there is none. */
/**
 * A background refresh of a requirement's links (ADR-096): whether one the user asked for is still
 * updating, and how the last one ended. `problem` holds the status and detail the refresh answered
 * when it couldn't save; null when it was saved or none has finished.
 */
export type EvidenceRefreshStatus = { updating: boolean; finishedAt: string | null; problem: { status: number; detail: string | null } | null };

/** Validates a refresh status from an API response. Throws when the shape is not the documented one. */
export function parseEvidenceRefreshStatus(value: unknown): EvidenceRefreshStatus {
  const item = value as Record<string, unknown> | null;
  const problem = item?.problem as Record<string, unknown> | null | undefined;
  if (typeof item !== "object" || item === null || typeof item.updating !== "boolean" ||
      (item.finishedAt !== null && (typeof item.finishedAt !== "string" || Number.isNaN(Date.parse(item.finishedAt)))) ||
      (problem !== null && (typeof problem !== "object" || problem === undefined || !Number.isInteger(problem.status) ||
        (problem.detail !== null && typeof problem.detail !== "string")))) {
    throw new Error("The API returned an unexpected refresh status.");
  }
  return {
    updating: item.updating, finishedAt: item.finishedAt as string | null,
    problem: problem === null ? null : { status: problem.status as number, detail: problem.detail as string | null },
  };
}

export function problemDetail(problem: unknown): string | null {
  const detail = (problem as { detail?: unknown } | null)?.detail;
  return typeof detail === "string" && detail ? detail : null;
}

/** Says how many evidence links a requirement has, such as "No evidence" or "3 evidence links". */
export function evidenceCountText(count: number): string {
  return count === 0 ? "No evidence" : count === 1 ? "1 evidence link" : `${count} evidence links`;
}

export const EVIDENCE_SEARCH_MAX = 200;

/** An issue or pull request found by words in its title (ADR-054). `linked` says it is linked to this requirement already. */
export type EvidenceSearchItem = {
  number: number; kind: "issue" | "pull_request"; title: string; state: "open" | "closed" | "merged";
  author: string | null; url: string; linked: boolean;
};

/** Validates title search results from an API response. Throws when the shape is not the documented one. */
export function parseEvidenceSearch(value: unknown): EvidenceSearchItem[] {
  const items = (value as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error("The API returned unexpected search results.");
  return items.map((entry: unknown) => {
    const item = entry as Record<string, unknown> | null;
    if (typeof item !== "object" || item === null || typeof item.number !== "number" || !Number.isInteger(item.number) || item.number < 1 ||
        (item.kind !== "issue" && item.kind !== "pull_request") || typeof item.title !== "string" ||
        (item.state !== "open" && item.state !== "closed" && item.state !== "merged") ||
        (item.author !== null && typeof item.author !== "string") || !isGitHubLink(item.url) || typeof item.linked !== "boolean") {
      throw new Error("The API returned unexpected search results.");
    }
    return {
      number: item.number, kind: item.kind, title: item.title, state: item.state, author: item.author as string | null,
      url: item.url as string, linked: item.linked,
    };
  });
}

const EVENT_ACTIONS = ["added", "removed", "confirmed", "rejected", "moved_in", "moved_out"] as const;

/**
 * A change to a requirement's links, with what the link was then (ADR-054, ADR-056). A move names
 * the requirement on its other side, which is null for every other change.
 */
export type EvidenceEvent = {
  id: string; evidenceId: string; action: (typeof EVENT_ACTIONS)[number]; kind: Evidence["kind"]; label: string; title: string;
  actor: string; occurredAt: string; otherRequirementId: string | null; otherRequirementTitle: string | null;
};

/**
 * Validates a requirement's evidence history from an API response, newest first. The previous API
 * (ADR-044) sends no other requirement; its events have none.
 */
export function parseEvidenceHistory(value: unknown): EvidenceEvent[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected evidence history.");
  return value.map((entry: unknown) => {
    const item = entry as Record<string, unknown> | null;
    const otherId = item?.otherRequirementId === undefined ? null : item.otherRequirementId;
    const otherTitle = item?.otherRequirementTitle === undefined ? null : item.otherRequirementTitle;
    if (typeof item !== "object" || item === null || typeof item.id !== "string" || typeof item.evidenceId !== "string" ||
        !EVENT_ACTIONS.includes(item.action as EvidenceEvent["action"]) ||
        (otherId !== null && typeof otherId !== "string") || (otherTitle !== null && typeof otherTitle !== "string") ||
        (item.kind !== "issue" && item.kind !== "pull_request" && item.kind !== "commit" && item.kind !== "release") ||
        typeof item.label !== "string" || typeof item.title !== "string" || typeof item.actor !== "string" || !isDate(item.occurredAt)) {
      throw new Error("The API returned an unexpected evidence history.");
    }
    return {
      id: item.id, evidenceId: item.evidenceId, action: item.action as EvidenceEvent["action"], kind: item.kind, label: item.label, title: item.title,
      actor: item.actor, occurredAt: item.occurredAt, otherRequirementId: otherId, otherRequirementTitle: otherTitle,
    };
  });
}

/** Describes one change to the links, such as "Linked #12 “Guests cannot pay”" or "Moved #15 “Add checkout” to “Guest checkout”". */
export function evidenceEventText(event: Pick<EvidenceEvent, "action" | "label" | "title" | "otherRequirementTitle">): string {
  const item = `${event.label} “${event.title}”`;
  const other = `“${event.otherRequirementTitle ?? "another requirement"}”`;
  switch (event.action) {
    case "added": return `Linked ${item}`;
    case "removed": return `Removed ${item}`;
    case "confirmed": return `Confirmed suggestion ${item}`;
    case "rejected": return `Rejected suggestion ${item}`;
    case "moved_in": return `Moved ${item} here from ${other}`;
    case "moved_out": return `Moved ${item} to ${other}`;
  }
}

/**
 * A pull request that says it closes an issue linked to the requirement (ADR-056). It is not
 * evidence until a person confirms it. `reference` is what was found, such as "Closes #184".
 */
export type EvidenceSuggestion = {
  id: string; number: number; title: string; state: "open" | "closed" | "merged"; author: string | null; url: string;
  reference: string; foundAt: string;
};

/** Validates a list of suggestions from an API response. Throws when the shape is not the documented one. */
export function parseEvidenceSuggestions(value: unknown): EvidenceSuggestion[] {
  if (!Array.isArray(value)) throw new Error("The API returned unexpected suggestions.");
  return value.map((entry: unknown) => {
    const item = entry as Record<string, unknown> | null;
    if (typeof item !== "object" || item === null || typeof item.id !== "string" || typeof item.number !== "number" ||
        !Number.isInteger(item.number) || item.number < 1 || typeof item.title !== "string" ||
        (item.state !== "open" && item.state !== "closed" && item.state !== "merged") ||
        (item.author !== null && typeof item.author !== "string") || !isGitHubLink(item.url) ||
        typeof item.reference !== "string" || !isDate(item.foundAt)) {
      throw new Error("The API returned unexpected suggestions.");
    }
    return {
      id: item.id, number: item.number, title: item.title, state: item.state, author: item.author as string | null,
      url: item.url as string, reference: item.reference, foundAt: item.foundAt,
    };
  });
}
