import { notFound } from "next/navigation";
import { cache } from "react";
import { apiFetch } from "./api";
import {
  isUuid, parseMembers, parseMilestones, parseProject, parseRequirementSummaries,
  type Project, type ProjectMember, type RequirementSummary,
} from "./projects";
import { parseCriteriaVersion, parseCriteriaVersions, type CriteriaVersion } from "./criteria-versions";
import { parseFollowUps, type FollowUps } from "./follow-ups";
import { parseComments, type Comments } from "./comments";
import { parseDocument, parseDocuments, type ProjectDocument } from "./documents";
import {
  parseEvidenceHistory, parseEvidenceList, parseEvidenceSuggestions, type Evidence, type EvidenceEvent, type EvidenceSuggestion,
} from "./evidence";
import { parseRequirement, type Requirement } from "./requirements";
import { parseProjectEvents, type ProjectEvent } from "./project-events";
import { parseAuditTrail, parseRequirementEvents, type AuditEntry, type RequirementEvent } from "./requirement-events";
import { parseRelease, parseReleases, type ProjectRelease } from "./releases";
import {
  parseProjectVerificationRun, parseProjectVerificationRuns, parseVerificationRuns, parseVerificationSettings,
  type ProjectVerificationRun, type VerificationRun, type VerificationSettings,
} from "./verification";
import { parseReviews, type Review } from "./reviews";

/** Reads one API resource for the current request. Throws on any failure other than 404, which returns null. */
async function read(path: `/${string}`): Promise<unknown | null> {
  const response = await apiFetch(path);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GET ${path.split("/").slice(0, 2).join("/")} returned ${response.status}.`);
  return response.json();
}

/**
 * Loads a project the signed-in user belongs to, or shows the not-found page. The API answers
 * 404 for unknown projects and for non-members alike. Cached per request, so the project
 * layout and its pages share one call.
 */
export const requireProject = cache(async (projectId: string): Promise<Project> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}`) : null;
  if (body === null) notFound();
  return parseProject(body);
});

/**
 * Lists a project's active requirements, or only its archived ones, oldest first; with a
 * milestone, only those with that label (ADR-053). Call after `requireProject`.
 */
export const listRequirements = cache(async (projectId: string, archived = false, milestone = ""): Promise<RequirementSummary[]> => {
  const query = new URLSearchParams();
  if (archived) query.set("archived", "true");
  if (milestone) query.set("milestone", milestone);
  const search = query.size ? `?${query}` : "";
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/requirements${search}`) : null;
  if (body === null) notFound();
  return parseRequirementSummaries(body);
});

/**
 * Lists the milestone labels used on a project's active requirements, in order. Call after
 * `requireProject`. The previous API (ADR-044) answers 404, which reads as none.
 */
export const listMilestones = cache(async (projectId: string): Promise<string[]> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/milestones`) : null;
  return body === null ? [] : parseMilestones(body);
});

/** Lists a project's members, owner first. Call after `requireProject`. */
export const listMembers = cache(async (projectId: string): Promise<ProjectMember[]> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/members`) : null;
  if (body === null) notFound();
  return parseMembers(body);
});

/**
 * Loads a requirement of the given project, or shows the not-found page when it does not exist,
 * the user is not a member, or it belongs to a different project than the address says.
 */
export const requireRequirement = cache(async (projectId: string, requirementId: string): Promise<Requirement> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}`) : null;
  if (body === null) notFound();
  const requirement = parseRequirement(body);
  if (requirement.projectId !== projectId) notFound();
  return requirement;
});

/**
 * Lists a project's recorded releases, newest deployment first (ADR-066). Call after
 * `requireProject`. Returns null when an API older than release records answers 404.
 */
export const listReleases = cache(async (projectId: string): Promise<ProjectRelease[] | null> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/releases`) : null;
  return body === null ? null : parseReleases(body);
});

/** Loads a recorded release of the given project, or shows the not-found page. */
export const requireRelease = cache(async (projectId: string, releaseId: string): Promise<ProjectRelease> => {
  const body = isUuid(releaseId) ? await read(`/releases/${releaseId}`) : null;
  if (body === null) notFound();
  const release = parseRelease(body);
  if (release.projectId !== projectId) notFound();
  return release;
});

/**
 * Reads the project's predefined verification (ADR-070). Call after `requireProject`. Returns
 * null when an API older than verification answers 404.
 */
export const getVerificationSettings = cache(async (projectId: string): Promise<VerificationSettings | null> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/verification`) : null;
  return body === null ? null : parseVerificationSettings(body);
});

/** Lists a requirement's verification runs, newest first (ADR-070). Call after `requireRequirement`. Null from an older API. */
export const listVerificationRuns = cache(async (requirementId: string): Promise<VerificationRun[] | null> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/verification-runs`) : null;
  return body === null ? null : parseVerificationRuns(body);
});

/** Lists a project's newest verification runs across its requirements (ADR-089). Call after `requireProject`. Null from an older API. */
export const listProjectVerificationRuns = cache(async (projectId: string): Promise<{ runs: ProjectVerificationRun[]; more: boolean } | null> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/verification/runs`) : null;
  return body === null ? null : parseProjectVerificationRuns(body);
});

/** Loads one verification run of a project, or shows the not-found page. Call after `requireProject`. */
export const requireProjectVerificationRun = cache(async (projectId: string, runId: string): Promise<ProjectVerificationRun> => {
  const body = isUuid(projectId) && isUuid(runId) ? await read(`/projects/${projectId}/verification/runs/${runId}`) : null;
  if (body === null) notFound();
  return parseProjectVerificationRun(body);
});

/** Lists the issues and pull requests linked to a requirement, oldest first. Call after `requireRequirement`. */
export const listEvidence = cache(async (requirementId: string): Promise<Evidence[]> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/evidence`) : null;
  if (body === null) notFound();
  return parseEvidenceList(body);
});

/**
 * Lists every recorded change to a requirement itself, newest first (ADR-065). Call after
 * `requireRequirement`. Returns null when it can't be read: an API older than the record answers 404.
 */
export const listRequirementEvents = cache(async (requirementId: string): Promise<RequirementEvent[] | null> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/events`) : null;
  return body === null ? null : parseRequirementEvents(body);
});

/**
 * Lists a project's newest changes across its requirements, evidence links, decisions, follow-ups,
 * comments, and settings (ADR-065, ADR-091). Call after `requireProject`. Returns null when an API older than the
 * audit trail answers 404.
 */
export const listProjectAudit = cache(async (projectId: string): Promise<AuditEntry[] | null> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/audit`) : null;
  return body === null ? null : parseAuditTrail(body);
});

/** Lists project settings changes after `requireProject`. An older API returns 404. */
export const listProjectEvents = cache(async (projectId: string): Promise<ProjectEvent[] | null> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/settings/history`) : null;
  return body === null ? null : parseProjectEvents(body);
});

/**
 * Lists every evidence link added to or removed from a requirement, newest first (ADR-054). Call
 * after `requireRequirement`. Returns null when it can't be read: the previous API (ADR-044) answers 404.
 */
export const listEvidenceHistory = cache(async (requirementId: string): Promise<EvidenceEvent[] | null> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/evidence/history`) : null;
  return body === null ? null : parseEvidenceHistory(body);
});

/**
 * Lists a requirement's undecided link suggestions (ADR-056). Call after `requireRequirement`.
 * The previous API (ADR-044) answers 404, which reads as none.
 */
export const listEvidenceSuggestions = cache(async (requirementId: string): Promise<EvidenceSuggestion[]> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/evidence/suggestions`) : null;
  return body === null ? [] : parseEvidenceSuggestions(body);
});

/** Lists the decisions recorded on a requirement, newest first. Call after `requireRequirement`. */
export const listReviews = cache(async (requirementId: string): Promise<Review[]> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/reviews`) : null;
  if (body === null) notFound();
  return parseReviews(body);
});

/**
 * Lists a requirement's acceptance-criteria versions, newest first (ADR-051). Call after
 * `requireRequirement`. Returns null when they can't be read: the previous API (ADR-044)
 * answers 404 although the versions exist, so this is not the same as an empty list.
 */
export const listCriteriaVersions = cache(async (requirementId: string): Promise<CriteriaVersion[] | null> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/criteria-versions`) : null;
  return body === null ? null : parseCriteriaVersions(body);
});

/** Loads one acceptance-criteria version, or shows the not-found page. Call after `requireRequirement`. */
export const requireCriteriaVersion = cache(async (requirementId: string, number: string): Promise<CriteriaVersion> => {
  const body = isUuid(requirementId) && /^[1-9]\d{0,8}$/.test(number)
    ? await read(`/requirements/${requirementId}/criteria-versions/${number}`) : null;
  if (body === null) notFound();
  return parseCriteriaVersion(body);
});

/**
 * Loads a requirement's follow-up links and their history (ADR-052). Call after
 * `requireRequirement`. The previous API (ADR-044) answers 404, which reads as none.
 */
export const listFollowUps = cache(async (requirementId: string): Promise<FollowUps> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/follow-ups`) : null;
  return body === null ? { followUpOf: [], followedUpBy: [], history: [] } : parseFollowUps(body);
});

/**
 * Loads a requirement's comments and their history (ADR-059). Call after `requireRequirement`.
 * Returns null when they can't be read: the previous API (ADR-044) answers 404.
 */
export const listComments = cache(async (requirementId: string): Promise<Comments | null> => {
  const body = isUuid(requirementId) ? await read(`/requirements/${requirementId}/comments`) : null;
  return body === null ? null : parseComments(body);
});

/** Lists a project's active documents, newest first. Call after `requireProject`. */
export const listDocuments = cache(async (projectId: string): Promise<ProjectDocument[]> => {
  const body = isUuid(projectId) ? await read(`/projects/${projectId}/documents`) : null;
  if (body === null) notFound();
  return parseDocuments(body);
});

/**
 * Loads a document of the given project, or shows the not-found page when it does not exist,
 * the user is not a member, or it belongs to a different project than the address says.
 */
export const requireDocument = cache(async (projectId: string, documentId: string): Promise<ProjectDocument> => {
  const body = isUuid(documentId) ? await read(`/documents/${documentId}`) : null;
  if (body === null) notFound();
  const document = parseDocument(body);
  if (document.projectId !== projectId) notFound();
  return document;
});
