import type { Project, RequirementSummary } from "./projects";
import type { Decision, ReviewSummary } from "./reviews";
import { canReview } from "./team-types";

/**
 * Why a requirement is waiting for a decision (US-48): it has none yet, its acceptance criteria
 * changed after the latest one (ADR-051), or the requirement or its evidence changed since.
 */
export type WaitingReason = "not_reviewed" | "needs_review" | "outdated";

/** A requirement waiting for the signed-in user's decision, with the project it belongs to. */
export type ReviewQueueItem = { project: Project; requirement: RequirementSummary; reason: WaitingReason };

/** Says why a requirement is waiting, or null when its latest decision still matches it. */
export function waitingReason(review: ReviewSummary | null): WaitingReason | null {
  if (!review) return "not_reviewed";
  if (review.criteriaChanged) return "needs_review";
  return review.outdated ? "outdated" : null;
}

/** Whether the signed-in user can record decisions in a project that is still active. */
export function canReviewIn(project: Pick<Project, "teamRole" | "archivedAt">): boolean {
  return project.archivedAt === null && canReview(project.teamRole);
}

/** Evidence complete first, then the longest-waiting (least recently changed), then by title. */
function waitingOrder(a: { requirement: RequirementSummary }, b: { requirement: RequirementSummary }): number {
  return Number(b.requirement.evidenceComplete) - Number(a.requirement.evidenceComplete) ||
    Date.parse(a.requirement.updatedAt) - Date.parse(b.requirement.updatedAt) ||
    a.requirement.title.localeCompare(b.requirement.title) || a.requirement.id.localeCompare(b.requirement.id);
}

/**
 * The active requirements of one project waiting for a decision (US-55), whoever is reading:
 * those with Evidence complete first, then the longest-waiting (least recently changed), then by
 * title. Archived requirements and those whose latest decision is current are left out.
 */
export function waitingIn(requirements: RequirementSummary[]): { requirement: RequirementSummary; reason: WaitingReason }[] {
  const items: { requirement: RequirementSummary; reason: WaitingReason }[] = [];
  for (const requirement of requirements) {
    if (requirement.archivedAt !== null) continue;
    const reason = waitingReason(requirement.review);
    if (reason) items.push({ requirement, reason });
  }
  return items.sort(waitingOrder);
}

/**
 * Lists the active requirements waiting for a decision across the projects the user can review
 * in, in the order of `waitingIn` across all of them. Projects the user can only read and
 * archived projects are left out.
 */
export function reviewQueue(entries: { project: Project; requirements: RequirementSummary[] }[]): ReviewQueueItem[] {
  const items = entries.filter(({ project }) => canReviewIn(project))
    .flatMap(({ project, requirements }) => waitingIn(requirements).map(item => ({ project, ...item })));
  return items.sort(waitingOrder);
}

/**
 * Counts a project's active requirements by where their review stands (US-55): each current
 * decision by kind, and those waiting for one. Every active requirement is in exactly one count.
 */
export function decisionCounts(requirements: RequirementSummary[]): Record<Decision | "waiting", number> {
  const counts: Record<Decision | "waiting", number> = { accepted: 0, rejected: 0, more_evidence: 0, waiting: 0 };
  for (const requirement of requirements) {
    if (requirement.archivedAt !== null) continue;
    const review = requirement.review;
    if (!review || waitingReason(review) !== null) counts.waiting++;
    else counts[review.decision]++;
  }
  return counts;
}

/** Why one requirement waits, as the page says it. */
export const WAITING_REASON_TEXT: Record<WaitingReason, string> = {
  not_reviewed: "Not reviewed yet",
  needs_review: "Acceptance criteria changed since the decision",
  outdated: "Changed since the decision",
};

/** The queue split by project, in the order each project's first waiting requirement appears. */
export function groupQueueByProject(items: ReviewQueueItem[]): { project: Project; items: ReviewQueueItem[] }[] {
  const groups = new Map<string, { project: Project; items: ReviewQueueItem[] }>();
  for (const item of items) {
    const group = groups.get(item.project.id) ?? { project: item.project, items: [] };
    group.items.push(item);
    groups.set(item.project.id, group);
  }
  return [...groups.values()];
}

/** Counts the queue by reason, such as "2 not reviewed, 1 changed since the decision". */
export function waitingText(items: Pick<ReviewQueueItem, "reason">[]): string {
  const count = (reason: WaitingReason) => items.filter(item => item.reason === reason).length;
  const parts = [
    [count("not_reviewed"), "not reviewed"],
    [count("needs_review"), "criteria changed"],
    [count("outdated"), "changed since the decision"],
  ] as const;
  return parts.filter(([n]) => n > 0).map(([n, text]) => `${n} ${text}`).join(", ");
}
