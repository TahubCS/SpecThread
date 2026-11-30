import type { CommentEvent } from "./comments";
import type { CriteriaVersion } from "./criteria-versions";
import { evidenceEventText, evidenceLabel, type Evidence, type EvidenceCheck, type EvidenceEvent } from "./evidence";
import { followUpEventText, type FollowUpEvent } from "./follow-ups";
import { formatDeployedOn, type ProjectRelease } from "./releases";
import { requirementEventText, type RequirementEvent } from "./requirement-events";
import { decisionText, type Review } from "./reviews";
import { verificationRunText, type VerificationRun } from "./verification";

/**
 * Where an event in a requirement's evidence thread comes from: a person's action in SpecThread,
 * or what GitHub reported about linked work. GitHub events name the GitHub account, or "GitHub"
 * for automated checks.
 */
export type ThreadSource = "specthread" | "github";

/** What kind of thing happened, for the marker beside it. */
export type ThreadKind =
  | "requirement" | "change" | "criteria" | "link" | "issue" | "pull_request" | "commit" | "check" | "release" | "deployment"
  | "verification" | "follow_up" | "comment" | "decision";

/**
 * One event in a requirement's evidence thread (US-16): what happened, who did it, and when.
 * `detail` is extra text, such as a decision's note. `url` opens the item on GitHub; `page` opens
 * a page in SpecThread, such as a recorded release or the requirement's comments.
 */
export type ThreadEvent = {
  id: string;
  at: string;
  kind: ThreadKind;
  source: ThreadSource;
  text: string;
  actor: string;
  detail: string | null;
  url: string | null;
  page: string | null;
  result: EvidenceCheck["result"] | null;
};

const checkResultText: Record<EvidenceCheck["result"], string> = {
  passed: "Check passed", failed: "Check failed", running: "Check running", skipped: "Check skipped", cancelled: "Check cancelled",
  neutral: "Check finished without a result",
};

// Among events at the same moment, the order things happen in: the requirement and its edits
// first, work exists before it is linked, links before checks report, and decisions last.
const kindOrder: Record<ThreadKind, number> = {
  requirement: 0, change: 1, criteria: 2, issue: 3, pull_request: 4, commit: 5, release: 6, deployment: 7, link: 8, follow_up: 9,
  verification: 10, check: 11, comment: 12, decision: 13,
};

// A finished verification run's result, in the check marker's terms; "not_started" has no marker of its own.
const runResult: Partial<Record<NonNullable<VerificationRun["result"]>, EvidenceCheck["result"]>> = {
  passed: "passed", failed: "failed", cancelled: "cancelled", skipped: "skipped", neutral: "neutral",
};

/**
 * Builds a requirement's evidence thread, oldest first and newest last (US-16, US-47): the
 * requirement's creation and every later change to it (edits naming what changed, archive and
 * restore, milestone set or cleared), each saved version of its acceptance criteria, every change
 * to its evidence links and follow-up links, what GitHub reported for the work that is linked now
 * (issues and pull requests opened, merged, or closed; commits; every finished check run; releases
 * published), the releases recorded for the project that include it or did through a change since
 * unlinked or moved away, every verification run
 * requested and how it finished, every comment posted, edited, or deleted (never its text), and
 * every review decision with its note.
 *
 * GitHub's events are those of the links as they are now: work that was unlinked keeps only its
 * "Linked" and "Removed" events. A check or verification run that is still running has no finish
 * time yet and appears once it reports. A source passed as null couldn't be read; the rest of the
 * thread is built without it. `nameOf` turns a SpecThread user ID into a name.
 */
export function buildThread({
  requirement, versions, evidence, history, reviews, changes = [], releases = [], runs = [], followUps = [], comments = [], nameOf,
}: {
  requirement: { id: string; projectId: string; createdBy: string; createdAt: string };
  versions: CriteriaVersion[] | null;
  evidence: Evidence[];
  history: EvidenceEvent[] | null;
  reviews: Review[];
  changes?: RequirementEvent[] | null;
  releases?: ProjectRelease[] | null;
  runs?: VerificationRun[] | null;
  followUps?: FollowUpEvent[];
  comments?: CommentEvent[] | null;
  nameOf: (userId: string) => string;
}): ThreadEvent[] {
  const events: ThreadEvent[] = [];
  const add = (event: Omit<ThreadEvent, "detail" | "url" | "page" | "result"> & Partial<Pick<ThreadEvent, "detail" | "url" | "page" | "result">>) =>
    events.push({ detail: null, url: null, page: null, result: null, ...event });
  const projectPath = `/projects/${requirement.projectId}`;
  const requirementPath = (id: string) => `${projectPath}/requirements/${id}`;

  add({ id: `requirement-${requirement.id}`, at: requirement.createdAt, kind: "requirement", source: "specthread",
    text: "Requirement created", actor: nameOf(requirement.createdBy) });

  // The creation is shown once, from the requirement itself, so an older record without it reads the same.
  for (const change of changes ?? []) {
    if (change.action === "created") continue;
    add({ id: `change-${change.id}`, at: change.occurredAt, kind: "change", source: "specthread", text: requirementEventText(change),
      actor: nameOf(change.actor) });
  }

  for (const version of versions ?? []) {
    add({
      id: `criteria-${version.number}`, at: version.createdAt, kind: "criteria", source: "specthread",
      text: version.number === 1
        ? `Acceptance criteria version 1 saved (${criteriaCount(version.criteria.length)})`
        : `Acceptance criteria changed to version ${version.number} (${criteriaCount(version.criteria.length)})`,
      actor: nameOf(version.createdBy),
    });
  }

  for (const event of history ?? []) {
    add({ id: `link-${event.id}`, at: event.occurredAt, kind: "link", source: "specthread", text: evidenceEventText(event), actor: nameOf(event.actor) });
  }

  for (const item of evidence) {
    const label = evidenceLabel(item);
    const author = item.author ?? "an unknown author";
    const github = { source: "github" as const, url: item.url };
    switch (item.kind) {
      case "issue":
        add({ ...github, id: `github-${item.id}-opened`, at: item.githubCreatedAt, kind: "issue", text: `Issue ${label} “${item.title}” opened`, actor: author });
        if (item.state === "closed" && item.githubClosedAt) {
          add({ ...github, id: `github-${item.id}-closed`, at: item.githubClosedAt, kind: "issue", text: `Issue ${label} closed`, actor: "GitHub" });
        }
        break;
      case "pull_request":
        add({ ...github, id: `github-${item.id}-opened`, at: item.githubCreatedAt, kind: "pull_request",
          text: `Pull request ${label} “${item.title}” opened`, actor: author });
        if (item.state !== "open" && item.githubClosedAt) {
          add({ ...github, id: `github-${item.id}-closed`, at: item.githubClosedAt, kind: "pull_request",
            text: item.state === "merged" ? `Pull request ${label} merged` : `Pull request ${label} closed without merging`, actor: "GitHub" });
        }
        break;
      case "commit":
        add({ ...github, id: `github-${item.id}-committed`, at: item.githubCreatedAt, kind: "commit", text: `Commit ${label} “${item.title}”`, actor: author });
        break;
      case "release": {
        const included = evidence.filter(other => item.contains?.[other.id] === true).map(evidenceLabel);
        add({ ...github, id: `github-${item.id}-published`, at: item.githubCreatedAt, kind: "release",
          text: `${item.prerelease ? "Pre-release" : "Release"} ${label} “${item.title}” published`, actor: author,
          detail: included.length > 0 ? `Includes ${included.join(", ")}` : null });
        break;
      }
    }
    (item.checks ?? []).forEach((check, index) => {
      if (!check.completedAt) return;
      add({ id: `check-${item.id}-${index}`, at: check.completedAt, kind: "check", source: "github",
        text: `${checkResultText[check.result]}: ${check.name} on ${label}`, actor: "GitHub", url: check.url, result: check.result });
    });
  }

  for (const event of followUps) {
    const other = event.requirementId === requirement.id ? event.originalRequirementId : event.requirementId;
    add({ id: `follow-up-${event.id}`, at: event.occurredAt, kind: "follow_up", source: "specthread",
      text: followUpEventText(event, requirement.id), actor: nameOf(event.actor), page: requirementPath(other) });
  }

  // A release that included a change since unlinked or moved away still happened, so it stays,
  // saying the change no longer counts here.
  for (const release of releases ?? []) {
    const included = release.requirements.find(item => item.id === requirement.id);
    const former = included ? undefined : release.formerRequirements.find(item => item.id === requirement.id);
    if (!included && !former) continue;
    const labels = (included ?? former)!.changes.map(change => change.label).join(", ");
    const name = release.name && release.name !== release.tag ? ` “${release.name}”` : "";
    add({ id: `deployment-${release.id}`, at: release.recordedAt, kind: "deployment", source: "specthread",
      text: `Release ${release.tag}${name} recorded as deployed to ${release.environment} on ${formatDeployedOn(release.deployedOn)}`,
      actor: nameOf(release.recordedBy), page: `${projectPath}/releases/${release.id}`,
      detail: !labels ? null : included ? `Includes ${labels}` : `Included ${labels}, since unlinked from this requirement`,
    });
  }

  for (const run of runs ?? []) {
    const what = `${run.workflow} on ${run.branch}`;
    add({ id: `verification-${run.id}-requested`, at: run.requestedAt, kind: "verification", source: "specthread",
      text: `Verification requested: ${what}`, actor: nameOf(run.requestedBy) });
    if (run.status !== "completed") continue;
    add({ id: `verification-${run.id}-finished`, at: run.completedAt ?? run.checkedAt ?? run.requestedAt, kind: "verification", source: "github",
      text: `${verificationRunText(run)}: verification ${what}`, actor: "GitHub", url: run.url, result: run.result ? runResult[run.result] ?? null : null });
  }

  for (const event of comments ?? []) {
    const noun = event.parentId === null ? "comment" : "reply";
    const whose = event.actor === event.authorId ? "their" : `${nameOf(event.authorId)}’s`;
    add({ id: `comment-${event.id}`, at: event.occurredAt, kind: "comment", source: "specthread", actor: nameOf(event.actor),
      text: event.action === "created" ? (event.parentId === null ? "Posted a comment" : "Replied to a comment")
        : `${event.action === "edited" ? "Edited" : "Deleted"} ${whose} ${noun}`,
      page: `${requirementPath(requirement.id)}#comments` });
  }

  for (const review of reviews) {
    add({
      id: `decision-${review.id}`, at: review.decidedAt, kind: "decision", source: "specthread",
      text: `${decisionText[review.decision]}${review.criteriaVersion === null ? "" : ` (acceptance criteria version ${review.criteriaVersion})`}`,
      actor: nameOf(review.decidedBy), detail: review.note || null,
    });
  }

  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => a.time - b.time || kindOrder[a.event.kind] - kindOrder[b.event.kind] || a.index - b.index)
    .map(({ event }) => event);
}

/** Counts the verification runs GitHub hasn't finished, whose result the thread shows once it reports. */
export function unfinishedRuns(runs: VerificationRun[] | null): number {
  return (runs ?? []).filter(run => run.status !== "completed").length;
}

/** Counts the checks on linked work that are still running, which the thread leaves out until they report. */
export function runningChecks(evidence: Evidence[]): number {
  return evidence.reduce((total, item) => total + (item.checks ?? []).filter(check => !check.completedAt).length, 0);
}

function criteriaCount(count: number): string {
  return count === 1 ? "1 criterion" : `${count} criteria`;
}
