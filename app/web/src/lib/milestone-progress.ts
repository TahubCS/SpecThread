import { requirementCounts, type RequirementSummary } from "./projects";

/** A milestone's status (US-51): every requirement Accepted; otherwise every one Evidence complete; otherwise neither. */
export type MilestoneStatus = "accepted" | "ready" | "in_progress";

export const MILESTONE_STATUS_TEXT: Record<MilestoneStatus, string> = {
  accepted: "Accepted", ready: "Ready for sign-off", in_progress: "In progress",
};

/** One milestone's progress; `label` is null for the requirements with no milestone. */
export type MilestoneProgress = {
  label: string | null; total: number; evidenceComplete: number; accepted: number; waiting: number; status: MilestoneStatus;
};

/** Whether a requirement waits for a decision: none yet, or its criteria, the requirement, or its evidence changed since. */
function waitsForDecision(requirement: Pick<RequirementSummary, "review">): boolean {
  const review = requirement.review;
  return !review || review.criteriaChanged || review.outdated;
}

/**
 * Groups a project's active requirements by milestone, in the order the project lists its
 * milestones, with the requirements that have none last. Each group counts its requirements,
 * those Evidence complete, those Accepted, and those waiting for a decision, and gets one
 * status. A milestone is never Accepted unless every requirement in it is.
 */
export function milestoneProgress(milestones: string[], requirements: RequirementSummary[]): MilestoneProgress[] {
  const groups: { label: string | null; requirements: RequirementSummary[] }[] = [
    ...milestones.map(label => ({ label, requirements: requirements.filter(requirement => requirement.milestone === label) })),
    { label: null, requirements: requirements.filter(requirement => requirement.milestone === null || !milestones.includes(requirement.milestone)) },
  ];
  return groups.filter(group => group.requirements.length > 0).map(({ label, requirements: members }) => {
    const counts = requirementCounts(members);
    const status: MilestoneStatus = counts.accepted === counts.total ? "accepted"
      : counts.evidenceComplete === counts.total ? "ready" : "in_progress";
    return { label, ...counts, waiting: members.filter(waitsForDecision).length, status };
  });
}
