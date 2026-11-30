import { EVIDENCE_PARTS, type EvidencePart, type RequirementSummary } from "./projects";
import { reviewStatus } from "./reviews";

/** One evidence cell of the traceability matrix: met, missing, or not sent by the API (ADR-044). */
export type MatrixCell = "met" | "missing" | "unknown";

/** A requirement's row in the traceability matrix (US-49). */
export type MatrixRow = {
  requirement: RequirementSummary;
  parts: Record<EvidencePart, MatrixCell>;
  complete: MatrixCell;
  decision: ReturnType<typeof reviewStatus>;
};

export const MATRIX_CELL_TEXT: Record<MatrixCell, string> = { met: "Met", missing: "Missing", unknown: "Not available" };

/** The matrix's column headings for the parts of the Evidence complete rule (ADR-057), in rule order. */
export const MATRIX_PART_HEADINGS: Record<EvidencePart, string> = {
  issue: "Issue", merged_pull_request: "Merged pull request", passing_checks: "Checks passed", release: "Release",
};

/**
 * Builds the traceability matrix, one row per requirement in the order given: each part of the
 * Evidence complete rule met or missing, Evidence complete itself, and the latest decision as the
 * requirement list words it. A requirement the API sent no evidence status for (an older API) shows
 * every evidence cell as not available rather than missing.
 */
export function traceabilityMatrix(requirements: RequirementSummary[]): MatrixRow[] {
  return requirements.map(requirement => {
    const known = requirement.evidenceComplete || requirement.evidenceMissing.length > 0;
    const cell = (met: boolean): MatrixCell => (known ? (met ? "met" : "missing") : "unknown");
    const parts = Object.fromEntries(EVIDENCE_PARTS.map(part => [part, cell(!requirement.evidenceMissing.includes(part))])) as Record<EvidencePart, MatrixCell>;
    return { requirement, parts, complete: cell(requirement.evidenceComplete), decision: reviewStatus(requirement.review) };
  });
}
