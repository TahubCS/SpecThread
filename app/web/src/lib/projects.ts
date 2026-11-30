import { isAccepted, isVersion, parseReviewSummary, type ReviewSummary } from "./reviews";
import { canEdit, canManageTeam, canReview, isTeamRole, type TeamRole } from "./team-types";

/**
 * A project as returned by the SpecThread API (docs/API.md). It belongs to a team; `teamRole`
 * is the signed-in user's role there, and `ownerUserId` is who created the project.
 */
export type Project = {
  id: string; name: string; ownerUserId: string; createdAt: string; archivedAt: string | null;
  teamId: string; teamName: string; teamRole: TeamRole;
};

/** Reports whether the signed-in user may rename or archive the project or change its repository: the team's Owner and Admins. */
export function canManageProject(project: Pick<Project, "teamRole">): boolean {
  return canManageTeam(project.teamRole);
}

/** Reports whether the signed-in user may create, edit, or archive the project's requirements and documents and change links (ADR-058). */
export function canEditProject(project: Pick<Project, "teamRole">): boolean {
  return canEdit(project.teamRole);
}

/** Reports whether the signed-in user may record review decisions in the project: everyone but Observers (ADR-058). */
export function canReviewProject(project: Pick<Project, "teamRole">): boolean {
  return canReview(project.teamRole);
}

/** One team's projects in the combined projects view. */
export type ProjectGroup = { teamId: string; teamName: string; teamRole: TeamRole; projects: Project[] };

/**
 * Groups projects by team for the combined projects view: teams by name (then ID, so teams with
 * the same name stay apart), each keeping its projects in the order given.
 */
export function groupProjectsByTeam(projects: Project[]): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>();
  for (const project of projects) {
    const group = groups.get(project.teamId);
    if (group) group.projects.push(project);
    else groups.set(project.teamId, { teamId: project.teamId, teamName: project.teamName, teamRole: project.teamRole, projects: [project] });
  }
  return [...groups.values()].sort((a, b) => a.teamName.localeCompare(b.teamName) || a.teamId.localeCompare(b.teamId));
}

export const PROJECT_NAME_MAX = 200;

/** Validates one project from an API response. Throws when the shape is not the documented one. */
export function parseProject(value: unknown): Project {
  const item = value as Record<string, unknown> | null;
  if (typeof item !== "object" || item === null || typeof item.id !== "string" || typeof item.name !== "string" ||
      typeof item.ownerUserId !== "string" || typeof item.createdAt !== "string" || Number.isNaN(Date.parse(item.createdAt)) ||
      (item.archivedAt !== null && typeof item.archivedAt !== "string") || typeof item.teamId !== "string" ||
      typeof item.teamName !== "string" || !isTeamRole(item.teamRole)) {
    throw new Error("The API returned an unexpected project.");
  }
  return {
    id: item.id, name: item.name, ownerUserId: item.ownerUserId, createdAt: item.createdAt, archivedAt: item.archivedAt,
    teamId: item.teamId, teamName: item.teamName, teamRole: item.teamRole,
  };
}

/** Validates a project list from an API response. Throws when it is not an array of projects. */
export function parseProjects(value: unknown): Project[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected project list.");
  return value.map(parseProject);
}

/** Returns the message to show for a trimmed project name, or null when the name is acceptable. */
export function projectNameError(name: string): string | null {
  if (!name) return "Enter a project name.";
  if (name.length > PROJECT_NAME_MAX) return `Use ${PROJECT_NAME_MAX} characters or fewer.`;
  return null;
}

/** Reads the first message for `field` from a 400 problem-details body, or null when there is none. */
export function fieldError(problem: unknown, field: string): string | null {
  const errors = (problem as { errors?: unknown } | null)?.errors;
  if (typeof errors !== "object" || errors === null) return null;
  const messages = (errors as Record<string, unknown>)[field];
  return Array.isArray(messages) && typeof messages[0] === "string" ? messages[0] : null;
}

/**
 * A requirement as listed for a project (docs/API.md). `evidenceCount` is how many evidence links
 * it has; `review` is its latest decision, or null. `milestone` is its milestone or sprint label
 * (ADR-053), and `criteriaVersion` its current acceptance-criteria version (ADR-051).
 * `evidenceComplete` is whether its evidence meets the team's Evidence complete rule, and
 * `evidenceMissing` lists the parts of that rule it does not meet (ADR-057). `sharedPullRequests`
 * are the numbers of its linked pull requests that another requirement of the project also links (US-18).
 */
export type RequirementSummary = {
  id: string; projectId: string; title: string; version: number;
  createdAt: string; updatedAt: string; archivedAt: string | null; evidenceCount: number; review: ReviewSummary | null;
  milestone: string | null; criteriaVersion: number | null; evidenceComplete: boolean; evidenceMissing: EvidencePart[];
  sharedPullRequests: number[];
};

/**
 * The parts of the Evidence complete rule, in the order the API lists missing ones (ADR-057): a
 * linked issue; a merged pull request; passing checks on each merged pull request's final commit;
 * and a linked or recorded release that includes each merged pull request (ADR-069).
 */
export const EVIDENCE_PARTS = ["issue", "merged_pull_request", "passing_checks", "release"] as const;
export type EvidencePart = typeof EVIDENCE_PARTS[number];

/** What each part of the Evidence complete rule asks for, as shown on a requirement page. */
export const EVIDENCE_PART_TEXT: Record<EvidencePart, string> = {
  issue: "A linked issue",
  merged_pull_request: "A merged pull request",
  passing_checks: "Checks passed on the final commit of each merged pull request",
  release: "A linked or recorded release that includes each merged pull request",
};

/** Short names for missing parts in a requirement row. */
export const EVIDENCE_PART_SHORT: Record<EvidencePart, string> = {
  issue: "issue", merged_pull_request: "merged pull request", passing_checks: "passing checks", release: "release",
};

/**
 * Reads `evidenceComplete` and `evidenceMissing` from an API response, or undefined when either
 * has the wrong shape. The previous API (ADR-044) may send neither, or no `evidenceMissing`: that
 * reads as not complete and nothing listed, so no part is claimed missing under the old rule.
 */
export function parseEvidenceStatus(item: Record<string, unknown> | null): { evidenceComplete: boolean; evidenceMissing: EvidencePart[] } | undefined {
  if (item?.evidenceMissing === undefined) {
    return item?.evidenceComplete === undefined || typeof item.evidenceComplete === "boolean"
      ? { evidenceComplete: false, evidenceMissing: [] } : undefined;
  }
  const missing = item.evidenceMissing;
  if (typeof item.evidenceComplete !== "boolean" || !Array.isArray(missing) ||
      !missing.every(part => (EVIDENCE_PARTS as readonly unknown[]).includes(part)) || new Set(missing).size !== missing.length ||
      item.evidenceComplete !== (missing.length === 0)) {
    return undefined;
  }
  return { evidenceComplete: item.evidenceComplete, evidenceMissing: EVIDENCE_PARTS.filter(part => missing.includes(part)) };
}

/** A project member with the name and email other members may see (docs/API.md). */
/** `commentEmails`: whether the member wants comment emails (US-39); an API from before it reads as yes. */
export type ProjectMember = { userId: string; name: string; email: string; joinedAt: string; isOwner: boolean; commentEmails: boolean };

const isDate = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));

/** Reports whether a route segment has the shape of a project or requirement ID, so other text never reaches an API path. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Reads a field that may be null, such as a milestone label or criteria version. A missing field,
 * as from the previous API (ADR-044), reads as null; a value of the wrong shape as undefined.
 */
export function optionalField<T>(value: unknown, valid: (value: unknown) => value is T): T | null | undefined {
  if (value === undefined || value === null) return null;
  return valid(value) ? value : undefined;
}

export const isLabel = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/**
 * Validates a requirement list from an API response. Throws when the shape is not the documented one.
 * The previous API (ADR-044) may send no `milestone`, `criteriaVersion`, `evidenceComplete`, `evidenceMissing`, or
 * `sharedPullRequests` (read as none shared).
 */
export function parseRequirementSummaries(value: unknown): RequirementSummary[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected requirement list.");
  return value.map((entry: unknown) => {
    const item = entry as Record<string, unknown> | null;
    const milestone = optionalField(item?.milestone, isLabel);
    const criteriaVersion = optionalField(item?.criteriaVersion, isVersion);
    const evidence = parseEvidenceStatus(item);
    const shared = item?.sharedPullRequests === undefined ? [] : item.sharedPullRequests;
    if (!Array.isArray(shared) || !shared.every(number => typeof number === "number" && Number.isInteger(number) && number > 0)) {
      throw new Error("The API returned an unexpected requirement.");
    }
    if (typeof item !== "object" || item === null || typeof item.id !== "string" || typeof item.projectId !== "string" ||
        typeof item.title !== "string" || typeof item.version !== "number" || !isDate(item.createdAt) ||
        !isDate(item.updatedAt) || (item.archivedAt !== null && typeof item.archivedAt !== "string") ||
        typeof item.evidenceCount !== "number" || !Number.isInteger(item.evidenceCount) || item.evidenceCount < 0 ||
        milestone === undefined || criteriaVersion === undefined || evidence === undefined) {
      throw new Error("The API returned an unexpected requirement.");
    }
    return {
      id: item.id, projectId: item.projectId, title: item.title, version: item.version,
      createdAt: item.createdAt, updatedAt: item.updatedAt, archivedAt: item.archivedAt, evidenceCount: item.evidenceCount,
      review: parseReviewSummary(item.review), milestone, criteriaVersion, ...evidence, sharedPullRequests: shared as number[],
    };
  });
}

/**
 * The evidence statuses a project's requirements can be counted and listed by (US-18): Evidence
 * complete, missing each part of the rule (a requirement missing two parts is in both), and
 * sharing a linked pull request with another requirement.
 */
export const EVIDENCE_FILTERS = ["complete", ...EVIDENCE_PARTS, "shared"] as const;
export type EvidenceFilter = (typeof EVIDENCE_FILTERS)[number];

/** How each evidence status reads after its count, such as "3 missing a release". */
export const EVIDENCE_FILTER_TEXT: Record<EvidenceFilter, string> = {
  complete: "Evidence complete",
  issue: "missing an issue",
  merged_pull_request: "missing a merged pull request",
  passing_checks: "missing passing checks",
  release: "missing a release",
  shared: "sharing a pull request with another requirement",
};

/** Reads an evidence status from the address, or null for anything else. */
export function parseEvidenceFilter(value: unknown): EvidenceFilter | null {
  return EVIDENCE_FILTERS.includes(value as EvidenceFilter) ? value as EvidenceFilter : null;
}

/** Whether a listed requirement has an evidence status. */
export function matchesEvidence(
  requirement: Pick<RequirementSummary, "evidenceComplete" | "evidenceMissing" | "sharedPullRequests">, filter: EvidenceFilter,
): boolean {
  if (filter === "complete") return requirement.evidenceComplete;
  if (filter === "shared") return requirement.sharedPullRequests.length > 0;
  return requirement.evidenceMissing.includes(filter);
}

/** Counts listed requirements by every evidence status, in EVIDENCE_FILTERS order. */
export function evidenceSummary(requirements: Pick<RequirementSummary, "evidenceComplete" | "evidenceMissing" | "sharedPullRequests">[]) {
  return EVIDENCE_FILTERS.map(filter => ({ filter, count: requirements.filter(requirement => matchesEvidence(requirement, filter)).length }));
}

/** Counts a set of listed requirements, such as one milestone, by Evidence complete and by Accepted. */
export function requirementCounts(requirements: Pick<RequirementSummary, "evidenceComplete" | "review">[]) {
  return {
    total: requirements.length,
    evidenceComplete: requirements.filter(requirement => requirement.evidenceComplete).length,
    accepted: requirements.filter(requirement => isAccepted(requirement.review)).length,
  };
}

/** Validates the milestone labels in use in a project. Throws when the shape is not the documented one. */
export function parseMilestones(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every(isLabel)) throw new Error("The API returned an unexpected milestone list.");
  return value;
}

/** Validates a member list from an API response. Throws when the shape is not the documented one. */
export function parseMembers(value: unknown): ProjectMember[] {
  if (!Array.isArray(value)) throw new Error("The API returned an unexpected member list.");
  return value.map((entry: unknown) => {
    const item = entry as Record<string, unknown> | null;
    if (typeof item !== "object" || item === null || typeof item.userId !== "string" || typeof item.name !== "string" ||
        typeof item.email !== "string" || !isDate(item.joinedAt) || typeof item.isOwner !== "boolean" ||
        (item.commentEmails !== undefined && typeof item.commentEmails !== "boolean")) {
      throw new Error("The API returned an unexpected project member.");
    }
    return {
      userId: item.userId, name: item.name, email: item.email, joinedAt: item.joinedAt, isOwner: item.isOwner,
      commentEmails: item.commentEmails !== false,
    };
  });
}

// Formatters are cached per time zone: building one is far slower than using it.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(kind: "date" | "dateTime" | "zone", timeZone: string): Intl.DateTimeFormat {
  const key = `${kind}:${timeZone}`;
  let cached = formatters.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat("en", kind === "date" ? { dateStyle: "medium", timeZone }
      : kind === "dateTime" ? { dateStyle: "medium", timeStyle: "short", timeZone } : { timeZone, timeZoneName: "short" });
    formatters.set(key, cached);
  }
  return cached;
}

/** A zone this runtime can format in, else UTC, so a stored name this browser doesn't know never breaks a page. */
export function usableTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return "UTC";
  try {
    formatter("date", timeZone);
    return timeZone;
  } catch {
    return "UTC";
  }
}

/**
 * Formats an API timestamp as a short date in the user's time zone (US-37), such as "Oct 8, 2026".
 * UTC unless a zone is given.
 */
export function formatDate(value: string, timeZone = "UTC"): string {
  return formatter("date", usableTimeZone(timeZone)).format(new Date(value));
}

/**
 * Formats an API timestamp as a date and time in the user's time zone, named after it, such as
 * "Oct 8, 2026, 2:05 PM UTC" or "Oct 8, 2026, 10:05 AM EDT", for discussion where order within a day matters.
 */
export function formatDateTime(value: string, timeZone = "UTC"): string {
  const zone = usableTimeZone(timeZone);
  const date = new Date(value);
  if (zone === "UTC") return `${formatter("dateTime", zone).format(date)} UTC`;
  const name = formatter("zone", zone).formatToParts(date).find(part => part.type === "timeZoneName")?.value ?? zone;
  return `${formatter("dateTime", zone).format(date)} ${name}`;
}
