import type { Project, RequirementSummary } from "./projects";
import type { ReviewSummary } from "./reviews";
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

/**
 * Lists the active requirements waiting for a decision across the projects the user can review
 * in: those with Evidence complete first, then the longest-waiting (least recently changed),
 * then by title. Projects the user can only read, archived projects, and archived requirements
 * are left out, as are requirements whose latest decision is current, whatever it was.
 */
export function reviewQueue(entries: { project: Project; requirements: RequirementSummary[] }[]): ReviewQueueItem[] {
  const items: ReviewQueueItem[] = [];
  for (const { project, requirements } of entries) {
    if (!canReviewIn(project)) continue;
    for (const requirement of requirements) {
      if (requirement.archivedAt !== null) continue;
      const reason = waitingReason(requirement.review);
      if (reason) items.push({ project, requirement, reason });
    }
  }
  return items.sort((a, b) =>
    Number(b.requirement.evidenceComplete) - Number(a.requirement.evidenceComplete) ||
    Date.parse(a.requirement.updatedAt) - Date.parse(b.requirement.updatedAt) ||
    a.requirement.title.localeCompare(b.requirement.title) || a.requirement.id.localeCompare(b.requirement.id));
}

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
