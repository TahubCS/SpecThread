"use server";

import { revalidatePath } from "next/cache";
import { apiFetch } from "@/lib/api";
import {
  EVIDENCE_SEARCH_MAX, evidenceReferenceError, parseEvidence, parseEvidenceRefreshStatus, parseEvidenceSearch,
  parseEvidenceSuggestions, problemDetail,
  type EvidenceSearchItem,
} from "@/lib/evidence";
import { fieldError, isUuid } from "@/lib/projects";
import { errorSummary } from "@/lib/error-summary";

export type EvidenceLinkState = { reference: string; error: string | null; linked: number };
export type EvidenceActionState = { error: string | null };
/** `updating` is true while a refresh still runs in the background; `requestedAt` tells one answer from the next. */
export type EvidenceRefreshState = { error: string | null; updating: boolean; requestedAt: number };
/** `items` is null until a search has been answered. */
export type EvidenceSearchState = { query: string; items: EvidenceSearchItem[] | null; error: string | null };

const GITHUB_DOWN = "GitHub could not be reached. Try again in a moment.";
const GITHUB_NOT_SET_UP = "GitHub is not set up for this SpecThread deployment yet.";
/**
 * Linking and refreshing read GitHub, one call per linked item and per release to compare, so
 * they get longer than an ordinary API call. Keep this below the page's maxDuration (ADR-048).
 */
const GITHUB_WRITE_TIMEOUT_MS = 55_000;
/** How long a refresh is waited for before the page shows it as still updating (ADR-096). */
const REFRESH_WAIT_MS = 8_000;
const REFRESH_POLL_MS = 400;
const REFRESH_FAILED = "The evidence could not be refreshed. Please try again.";

/** How a refresh that couldn't save is shown, as when the refresh answered directly. */
function refreshProblemText(status: number, detail: string | null): string {
  if (status === 403 || status === 409) return detail ?? REFRESH_FAILED;
  if (status === 502) return GITHUB_DOWN;
  if (status === 503) return GITHUB_NOT_SET_UP;
  return REFRESH_FAILED;
}

const refresh = (projectId: string, requirementId: string) =>
  revalidatePath(`/projects/${projectId}/requirements/${requirementId}`);

/**
 * Links an issue or pull request of the project's connected repository to a requirement.
 * The API reads it from GitHub first, so only items that exist there can be linked.
 */
export async function linkEvidence(
  projectId: string, requirementId: string, previous: EvidenceLinkState, formData: FormData,
): Promise<EvidenceLinkState> {
  const failed = "The link could not be added. Please try again.";
  const reference = String(formData.get("reference") ?? "").trim();
  const fail = (error: string): EvidenceLinkState => ({ reference, error, linked: previous.linked });
  const invalid = evidenceReferenceError(reference);
  if (invalid) return fail(invalid);
  if (!isUuid(projectId) || !isUuid(requirementId)) return fail(failed);

  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence`, { method: "POST", body: JSON.stringify({ reference }), timeoutMs: GITHUB_WRITE_TIMEOUT_MS });
    if (response.status === 400) return fail(fieldError(await response.json(), "reference") ?? failed);
    // 409 explains itself: no repository, already linked, archived, the limit, the app uninstalled,
    // or the evidence changing while GitHub was read.
    if (response.status === 409) return fail(problemDetail(await response.json()) ?? failed);
    if (response.status === 502) return fail(GITHUB_DOWN);
    if (response.status === 503) return fail(GITHUB_NOT_SET_UP);
    if (!response.ok) throw new Error(`Link evidence returned ${response.status}.`);
    parseEvidence(await response.json());
  } catch (error) {
    console.error("Link evidence failed", errorSummary(error));
    return fail(failed);
  }
  refresh(projectId, requirementId);
  return { reference: "", error: null, linked: previous.linked + 1 };
}

/**
 * Finds issues and pull requests of the project's connected repository by words in their titles
 * (ADR-054). Nothing is linked: each result is linked with `linkEvidence` by its number.
 */
export async function searchEvidence(
  projectId: string, requirementId: string, _previous: EvidenceSearchState, formData: FormData,
): Promise<EvidenceSearchState> {
  const failed = "GitHub could not be searched. Please try again.";
  const entry = formData.get("q");
  const query = typeof entry === "string" ? entry.trim() : "";
  const fail = (error: string): EvidenceSearchState => ({ query, items: null, error });
  if (!query) return fail("Enter words from the title of an issue or pull request.");
  if (query.length > EVIDENCE_SEARCH_MAX) return fail(`Use ${EVIDENCE_SEARCH_MAX} characters or fewer.`);
  if (!isUuid(projectId) || !isUuid(requirementId)) return fail(failed);

  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/search?${new URLSearchParams({ q: query })}`);
    if (response.status === 400) return fail(fieldError(await response.json(), "q") ?? failed);
    if (response.status === 409) return fail(problemDetail(await response.json()) ?? failed);
    if (response.status === 502) return fail(GITHUB_DOWN);
    if (response.status === 503) return fail(GITHUB_NOT_SET_UP);
    if (!response.ok) throw new Error(`Search evidence returned ${response.status}.`);
    return { query, items: parseEvidenceSearch(await response.json()), error: null };
  } catch (error) {
    console.error("Search evidence failed", errorSummary(error));
    return fail(failed);
  }
}

/** Looks for pull requests that say they close the linked issues (ADR-056). What it finds is suggested, never linked. */
export async function findSuggestions(projectId: string, requirementId: string): Promise<EvidenceActionState> {
  const failed = "Suggestions could not be found. Please try again.";
  if (!isUuid(projectId) || !isUuid(requirementId)) return { error: failed };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/suggestions/scan`, { method: "POST", timeoutMs: GITHUB_WRITE_TIMEOUT_MS });
    if (response.status === 409) return { error: problemDetail(await response.json()) ?? failed };
    if (response.status === 502) return { error: GITHUB_DOWN };
    if (response.status === 503) return { error: GITHUB_NOT_SET_UP };
    if (!response.ok) throw new Error(`Find suggestions returned ${response.status}.`);
    parseEvidenceSuggestions(await response.json());
  } catch (error) {
    console.error("Find suggestions failed", errorSummary(error));
    return { error: failed };
  }
  refresh(projectId, requirementId);
  return { error: null };
}

/** Confirms or rejects one suggestion, by the form's `suggestionId` and the button's `decision`. Both are recorded with who and when. */
export async function decideSuggestion(
  projectId: string, requirementId: string, _previous: EvidenceActionState, formData: FormData,
): Promise<EvidenceActionState> {
  const failed = "The suggestion could not be saved. Please try again.";
  const suggestionId = String(formData.get("suggestionId") ?? "");
  const decision = formData.get("decision");
  if (!isUuid(projectId) || !isUuid(requirementId) || !isUuid(suggestionId) || (decision !== "confirm" && decision !== "reject")) return { error: failed };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/suggestions/${suggestionId}/${decision}`, {
      method: "POST", timeoutMs: GITHUB_WRITE_TIMEOUT_MS,
    });
    // 409 explains itself: decided already, linked already, gone from GitHub, the limit, or archived.
    if (response.status === 409) return { error: problemDetail(await response.json()) ?? failed };
    if (response.status === 502) return { error: GITHUB_DOWN };
    if (response.status === 503) return { error: GITHUB_NOT_SET_UP };
    if (!response.ok) throw new Error(`Decide suggestion returned ${response.status}.`);
  } catch (error) {
    console.error("Decide suggestion failed", errorSummary(error));
    return { error: failed };
  }
  refresh(projectId, requirementId);
  return { error: null };
}

/** Moves a link to another requirement of the project in one step (ADR-056). Both requirements' histories show it. */
export async function moveEvidence(
  projectId: string, requirementId: string, _previous: EvidenceActionState, formData: FormData,
): Promise<EvidenceActionState> {
  const failed = "The link could not be moved. Please try again.";
  const evidenceId = String(formData.get("evidenceId") ?? "");
  const targetRequirementId = String(formData.get("targetRequirementId") ?? "");
  if (!targetRequirementId) return { error: "Choose the requirement to move this link to." };
  if (!isUuid(projectId) || !isUuid(requirementId) || !isUuid(evidenceId) || !isUuid(targetRequirementId)) return { error: failed };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/${evidenceId}/move`, {
      method: "POST", body: JSON.stringify({ targetRequirementId }), timeoutMs: GITHUB_WRITE_TIMEOUT_MS,
    });
    if (response.status === 400) return { error: fieldError(await response.json(), "targetRequirementId") ?? failed };
    if (response.status === 409) return { error: problemDetail(await response.json()) ?? failed };
    if (response.status === 502) return { error: GITHUB_DOWN };
    if (response.status === 503) return { error: GITHUB_NOT_SET_UP };
    if (!response.ok) throw new Error(`Move evidence returned ${response.status}.`);
    parseEvidence(await response.json());
  } catch (error) {
    console.error("Move evidence failed", errorSummary(error));
    return { error: failed };
  }
  // Both requirements change, along with the counts on the project's lists.
  revalidatePath(`/projects/${projectId}`, "layout");
  return { error: null };
}

/**
 * Refreshes a requirement's links from GitHub (ADR-096). The API runs the refresh on its background
 * worker; this waits up to REFRESH_WAIT_MS for it, so a small refresh shows its result or error as
 * before, and otherwise answers `updating`, after which the page asks evidenceRefreshState until it
 * is done. No request then lasts as long as reading many links from GitHub can.
 */
export async function refreshEvidence(projectId: string, requirementId: string): Promise<EvidenceRefreshState> {
  if (!isUuid(projectId) || !isUuid(requirementId)) return { error: REFRESH_FAILED, updating: false, requestedAt: Date.now() };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/refresh?background=true`, { method: "POST", timeoutMs: GITHUB_WRITE_TIMEOUT_MS });
    if (response.status === 403 || response.status === 409 || response.status === 502 || response.status === 503) {
      return { error: refreshProblemText(response.status, problemDetail(await response.json())), updating: false, requestedAt: Date.now() };
    }
    if (response.status !== 202) throw new Error(`Refresh evidence returned ${response.status}.`);
    parseEvidenceRefreshStatus(await response.json());
    for (const deadline = Date.now() + REFRESH_WAIT_MS; Date.now() < deadline;) {
      await new Promise(resolve => setTimeout(resolve, REFRESH_POLL_MS));
      const state = await evidenceRefreshState(projectId, requirementId);
      if (!state.updating) return state;
    }
  } catch (error) {
    console.error("Refresh evidence failed", error instanceof Error ? error.name : "unknown error");
    return { error: REFRESH_FAILED, updating: false, requestedAt: Date.now() };
  }
  return { error: null, updating: true, requestedAt: Date.now() };
}

/**
 * Whether the refresh the user asked for is still updating (ADR-096). Once it isn't, the page is
 * revalidated so it shows what was saved, and `error` says why nothing was, in the words the
 * refresh used before it ran in the background.
 */
export async function evidenceRefreshState(projectId: string, requirementId: string): Promise<EvidenceRefreshState> {
  if (!isUuid(projectId) || !isUuid(requirementId)) return { error: REFRESH_FAILED, updating: false, requestedAt: Date.now() };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/refresh`);
    if (!response.ok) throw new Error(`Read refresh status returned ${response.status}.`);
    const status = parseEvidenceRefreshStatus(await response.json());
    if (status.updating) return { error: null, updating: true, requestedAt: Date.now() };
    refresh(projectId, requirementId);
    return { error: status.problem && refreshProblemText(status.problem.status, status.problem.detail), updating: false, requestedAt: Date.now() };
  } catch (error) {
    console.error("Read refresh status failed", error instanceof Error ? error.name : "unknown error");
    return { error: REFRESH_FAILED, updating: false, requestedAt: Date.now() };
  }
}

/** Removes one link from a requirement. The issue or pull request on GitHub is not touched. */
export async function unlinkEvidence(
  projectId: string, requirementId: string, _previous: EvidenceActionState, formData: FormData,
): Promise<EvidenceActionState> {
  const failed = "The link could not be removed. Please try again.";
  const evidenceId = String(formData.get("evidenceId") ?? "");
  if (!isUuid(projectId) || !isUuid(requirementId) || !isUuid(evidenceId)) return { error: failed };
  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence/${evidenceId}`, { method: "DELETE" });
    if (response.status === 409) return { error: problemDetail(await response.json()) ?? failed };
    // Already removed by someone else: the page reload below shows the current list.
    if (!response.ok && response.status !== 404) throw new Error(`Unlink evidence returned ${response.status}.`);
  } catch (error) {
    console.error("Unlink evidence failed", errorSummary(error));
    return { error: failed };
  }
  refresh(projectId, requirementId);
  return { error: null };
}

/**
 * Links an issue or pull request from the project's Unlinked activity page (US-54) to the active
 * requirement chosen in the form, as linking on the requirement page does. The item then leaves
 * the list.
 */
export async function linkUnlinkedItem(
  projectId: string, number: number, _previous: EvidenceActionState, formData: FormData,
): Promise<EvidenceActionState> {
  const failed = "The link could not be added. Please try again.";
  const requirementId = String(formData.get("requirementId") ?? "");
  if (!requirementId) return { error: "Choose a requirement." };
  if (!isUuid(projectId) || !isUuid(requirementId) || !Number.isInteger(number) || number < 1) return { error: failed };

  try {
    const response = await apiFetch(`/requirements/${requirementId}/evidence`, {
      method: "POST", body: JSON.stringify({ reference: String(number) }), timeoutMs: GITHUB_WRITE_TIMEOUT_MS,
    });
    // 404: the requirement was archived or removed from view meanwhile.
    if (response.status === 404) return { error: "That requirement can't be linked to any more. Reload and choose another." };
    if (response.status === 400) return { error: fieldError(await response.json(), "reference") ?? failed };
    if (response.status === 403 || response.status === 409) return { error: problemDetail(await response.json()) ?? failed };
    if (response.status === 502) return { error: GITHUB_DOWN };
    if (response.status === 503) return { error: GITHUB_NOT_SET_UP };
    if (!response.ok) throw new Error(`Link unlinked item returned ${response.status}.`);
    parseEvidence(await response.json());
  } catch (error) {
    console.error("Link unlinked item failed", errorSummary(error));
    return { error: failed };
  }
  revalidatePath(`/projects/${projectId}/repository/unlinked`);
  refresh(projectId, requirementId);
  return { error: null };
}
