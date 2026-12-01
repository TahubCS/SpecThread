"use client";

import { useTimeZone } from "@/components/time-zone";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { CircleDot, GitCommitHorizontal, GitPullRequest, RefreshCw, Tag, X } from "lucide-react";
import {
  decideSuggestion, evidenceRefreshState, findSuggestions, linkEvidence, moveEvidence, refreshEvidence, searchEvidence, unlinkEvidence,
} from "@/app/projects/evidence-actions";
import {
  checkSummary, EVIDENCE_REFERENCE_MAX, EVIDENCE_SEARCH_MAX, evidenceChanges, evidenceEventText, evidenceLabel, releaseContents, releasesContaining,
  type Evidence, type EvidenceEvent, type EvidenceSuggestion,
} from "@/lib/evidence";
import { formatDate, formatDateTime } from "@/lib/projects";

const stateText = { open: "Open", closed: "Closed", merged: "Merged" } as const;
const kindText = { issue: "issue", pull_request: "pull request", commit: "commit", release: "release" } as const;
const icons = { issue: CircleDot, pull_request: GitPullRequest, commit: GitCommitHorizontal, release: Tag } as const;
const releaseStatusText = { "included": "Included", "not-included": "Not included", "not-merged": "Not merged", "not-checked": "Not checked" } as const;
// Results say what a recorded check reported, never that anything is verified or proven (ADR-004).
const resultText = { passed: "Check passed", failed: "Check failed", running: "Running", skipped: "Skipped", cancelled: "Cancelled", neutral: "Neutral" } as const;
const external = { target: "_blank", rel: "noreferrer" } as const;

/**
 * Renders a requirement's linked issues, pull requests, commits, and releases as a timeline,
 * oldest first, with what GitHub reported when they were last read. Pull requests and commits
 * show what changed, the results of their automated checks, and the linked releases that
 * include them; a pull request lists its commits; a release lists which linked changes it contains. Each
 * link names who added it and when (for a suggestion, who confirmed it). While the requirement can
 * change, members add a link by reference or by searching titles, remove one, and read everything
 * from GitHub again. `history` lists every change to the links (ADR-054); null when it can't be read.
 * `suggestions` are pull requests that say they close a linked issue, shown apart from the
 * evidence, which members confirm or reject; `moveTargets` are the requirements a link can move to (ADR-056).
 */
export function EvidencePanel({ projectId, requirementId, evidence, history = null, suggestions = [], moveTargets = [], repository, people, editable }: {
  projectId: string;
  requirementId: string;
  evidence: Evidence[];
  history?: EvidenceEvent[] | null;
  suggestions?: EvidenceSuggestion[];
  moveTargets?: { id: string; title: string }[];
  repository: string;
  /** Names of the project's members by user ID, for naming who added each link. */
  people: Record<string, string>;
  editable: boolean;
}) {
  const timeZone = useTimeZone();
  const [link, linkAction, linking] = useActionState(linkEvidence.bind(null, projectId, requirementId), { reference: "", error: null, linked: 0 });
  const [refreshed, refreshAction, refreshing] = useActionState(refreshEvidence.bind(null, projectId, requirementId),
    { error: null, updating: false, requestedAt: 0 });
  const [unlinked, unlinkAction, unlinking] = useActionState(unlinkEvidence.bind(null, projectId, requirementId), { error: null });
  const [moved, moveAction, moving] = useActionState(moveEvidence.bind(null, projectId, requirementId), { error: null });
  const [movingId, setMovingId] = useState<string | null>(null);
  const lastChecked = evidence.map(item => item.refreshedAt).sort().at(-1);

  return (
    <>
      {evidence.length === 0 ? (
        <p className="muted">No issues, pull requests, commits, or releases are linked yet.</p>
      ) : (
        <ul className="row-list evidence-rows" aria-label="Linked evidence">
          {evidence.map(item => {
            const Icon = icons[item.kind];
            const label = evidenceLabel(item);
            const changes = evidenceChanges(item);
            const inReleases = item.kind === "release" ? [] : releasesContaining(item, evidence);
            return (
              <li key={item.id}>
                <div className="row">
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="evidence-number">{label}</span>
                  <a className="row-title" href={item.url} {...external}>
                    {item.title}<span className="sr-only"> (opens GitHub in a new tab)</span>
                  </a>
                  {item.state ? (
                    <span className={`badge evidence-state is-${item.state}`}>
                      <span aria-hidden="true" />{stateText[item.state]}<span className="sr-only"> {kindText[item.kind]}</span>
                    </span>
                  ) : <span className="badge">{item.kind === "release" ? (item.prerelease ? "Pre-release" : "Release") : "Commit"}</span>}
                  <span className="row-meta">
                    {item.author ? `${item.author} · ` : ""}<time dateTime={item.githubCreatedAt}>{formatDate(item.githubCreatedAt, timeZone)}</time>
                  </span>
                  {editable && moveTargets.length > 0 && (
                    <button type="button" className="button secondary" aria-expanded={movingId === item.id} aria-label={`Move link to ${label}`}
                      onClick={() => setMovingId(current => current === item.id ? null : item.id)}>Move</button>
                  )}
                  {editable && (
                    <form action={unlinkAction}>
                      <input type="hidden" name="evidenceId" value={item.id} />
                      <button type="submit" className="icon-button" disabled={unlinking} aria-label={`Remove link to ${label}`}>
                        <X size={15} aria-hidden="true" />
                      </button>
                    </form>
                  )}
                </div>
                {item.kind === "commit" && changes && <p className="evidence-changes">{changes}</p>}
                {item.kind === "pull_request" && item.commits && <PullRequestCommits item={item} changes={changes} />}
                <Checks item={item} />
                {item.kind === "release" && <ReleaseContents release={item} evidence={evidence} />}
                {inReleases.length > 0 && <p className="evidence-changes">In {inReleases.length === 1 ? "release" : "releases"} {inReleases.join(", ")}</p>}
                <p className="evidence-changes">
                  {item.source === "suggested" ? "Suggested, confirmed" : "Linked"} by {people[item.linkedBy] ?? "a former member"} on{" "}
                  <time dateTime={item.linkedAt}>{formatDate(item.linkedAt, timeZone)}</time>
                </p>
                {movingId === item.id && (
                  <MoveForm evidenceId={item.id} label={label} targets={moveTargets} action={moveAction} pending={moving}
                    onCancel={() => setMovingId(null)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {unlinked.error && <p role="alert" className="notice notice-error">{unlinked.error}</p>}
      {moved.error && <p role="alert" className="notice notice-error">{moved.error}</p>}
      {evidence.length > 0 && (
        <form className="evidence-refresh" action={refreshAction}>
          <span className="muted">
            From {repository}. {lastChecked && <>Last read from GitHub <time dateTime={lastChecked}>{formatDate(lastChecked, timeZone)}</time>.</>}
          </span>
          {editable && (
            <button className="button secondary" type="submit" disabled={refreshing}>
              <RefreshCw size={14} aria-hidden="true" /> {refreshing ? "Refreshing..." : "Refresh from GitHub"}
            </button>
          )}
        </form>
      )}
      {refreshed.error && <p role="alert" className="notice notice-error">{refreshed.error}</p>}
      {refreshed.updating && <RefreshProgress key={refreshed.requestedAt} projectId={projectId} requirementId={requirementId} />}
      <Suggestions projectId={projectId} requirementId={requirementId} suggestions={suggestions} editable={editable} />
      {editable && <LinkForm key={link.linked} action={linkAction} pending={linking} state={link} repository={repository} />}
      {editable && (
        <SearchForm projectId={projectId} requirementId={requirementId} repository={repository} evidence={evidence}
          linkAction={linkAction} linking={linking} />
      )}
      {history && history.length > 0 && (
        <details className="review-history">
          <summary>{history.length === 1 ? "1 link change" : `${history.length} link changes`}</summary>
          <EvidenceHistory history={history} people={people} />
        </details>
      )}
    </>
  );
}

/** Renders the choice of requirement to move a link to. */
function MoveForm({ evidenceId, label, targets, action, pending, onCancel }: {
  evidenceId: string;
  label: string;
  targets: { id: string; title: string }[];
  action: (formData: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  return (
    <form className="evidence-link evidence-move" action={action} aria-label={`Move ${label}`}>
      <input type="hidden" name="evidenceId" value={evidenceId} />
      <div className="field">
        <label htmlFor={`evidence-move-${evidenceId}`}>Move {label} to</label>
        <div className="evidence-link-row">
          <select id={`evidence-move-${evidenceId}`} name="targetRequirementId" defaultValue="" required>
            <option value="" disabled>Choose a requirement</option>
            {targets.map(target => <option key={target.id} value={target.id}>{target.title}</option>)}
          </select>
          <button className="button secondary" type="submit" disabled={pending}>{pending ? "Moving..." : "Move link"}</button>
          <button className="button secondary" type="button" disabled={pending} onClick={onCancel}>Cancel</button>
        </div>
      </div>
      <p className="muted">Decisions on both requirements will need a new review, because their evidence changes.</p>
    </form>
  );
}

/**
 * Renders suggested links apart from the evidence, each labeled "Suggested" with the reference it
 * came from, for members to confirm or reject. They count as evidence only once confirmed.
 */
function Suggestions({ projectId, requirementId, suggestions, editable }: {
  projectId: string;
  requirementId: string;
  suggestions: EvidenceSuggestion[];
  editable: boolean;
}) {
  const [found, findAction, finding] = useActionState(findSuggestions.bind(null, projectId, requirementId), { error: null });
  const [decided, decideAction, deciding] = useActionState(decideSuggestion.bind(null, projectId, requirementId), { error: null });
  if (!editable && suggestions.length === 0) return null;
  return (
    <div className="evidence-suggestions">
      {suggestions.length > 0 && (
        <ul className="row-list evidence-rows" aria-label="Suggested links">
          {suggestions.map(item => (
            <li key={item.id}>
              <div className="row">
                <GitPullRequest size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="evidence-number">#{item.number}</span>
                <a className="row-title" href={item.url} {...external}>
                  {item.title}<span className="sr-only"> (opens GitHub in a new tab)</span>
                </a>
                <span className="badge is-suggested">Suggested</span>
                <span className={`badge evidence-state is-${item.state}`}><span aria-hidden="true" />{stateText[item.state]}</span>
                {item.author && <span className="row-meta">{item.author}</span>}
                {editable && (
                  <form className="suggestion-actions" action={decideAction}>
                    <input type="hidden" name="suggestionId" value={item.id} />
                    <button className="button secondary" type="submit" name="decision" value="confirm" disabled={deciding} aria-label={`Confirm #${item.number}`}>Confirm</button>
                    <button className="button secondary" type="submit" name="decision" value="reject" disabled={deciding} aria-label={`Reject #${item.number}`}>Reject</button>
                  </form>
                )}
              </div>
              <p className="evidence-changes">Its description says “{item.reference}”. Not evidence until confirmed.</p>
            </li>
          ))}
        </ul>
      )}
      {decided.error && <p role="alert" className="notice notice-error">{decided.error}</p>}
      {editable && (
        <form className="evidence-refresh" action={findAction}>
          <span className="muted">Finds pull requests that say they close a linked issue.</span>
          <button className="button secondary" type="submit" disabled={finding}>{finding ? "Finding..." : "Find suggestions"}</button>
        </form>
      )}
      {found.error && <p role="alert" className="notice notice-error">{found.error}</p>}
    </div>
  );
}

/** Lists changes to the evidence links, newest first, with who made each change and when. */
export function EvidenceHistory({ history, people }: { history: EvidenceEvent[]; people: Record<string, string> }) {
  const timeZone = useTimeZone();
  return (
    <ol className="follow-up-history" aria-label="Evidence link changes">
      {history.map(event => (
        <li key={event.id}>
          <span>{evidenceEventText(event)}</span>{" "}
          <span className="muted">
            by {people[event.actor] ?? "a former member"} on <time dateTime={event.occurredAt}>{formatDate(event.occurredAt, timeZone)}</time>
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Renders the search for issues and pull requests by words in their titles, and its results with
 * each one's state and author. A result is linked by its number through the same action as the
 * link field, so its messages appear there; one linked already says so.
 */
function SearchForm({ projectId, requirementId, repository, evidence, linkAction, linking }: {
  projectId: string;
  requirementId: string;
  repository: string;
  evidence: Evidence[];
  linkAction: (formData: FormData) => void;
  linking: boolean;
}) {
  const [search, searchAction, searching] = useActionState(searchEvidence.bind(null, projectId, requirementId), { query: "", items: null, error: null });
  // What is linked now, so results stay right after a link is added or removed without searching again.
  const linked = new Set(evidence.map(item => item.number).filter(number => number !== null));
  return (
    <>
      <form className="evidence-link" action={searchAction} aria-label="Find by title">
        <div className="field">
          <label htmlFor="evidence-search">Find an issue or pull request in {repository} by title</label>
          <div className="evidence-link-row">
            <input id="evidence-search" name="q" type="search" autoComplete="off" required maxLength={EVIDENCE_SEARCH_MAX}
              defaultValue={search.query} placeholder="Words from the title"
              aria-invalid={search.error ? true : undefined} aria-describedby={search.error ? "evidence-search-error" : undefined} />
            <button className="button secondary" type="submit" disabled={searching}>{searching ? "Searching..." : "Search"}</button>
          </div>
          {search.error && <p id="evidence-search-error" role="alert" className="notice notice-error">{search.error}</p>}
        </div>
      </form>
      {search.items && (search.items.length === 0 ? (
        <p className="muted" role="status">No issue or pull request in {repository} has those words in its title.</p>
      ) : (
        <ul className="row-list evidence-rows" aria-label="Search results">
          {search.items.map(item => {
            const Icon = icons[item.kind];
            const label = `#${item.number}`;
            return (
              <li key={item.number}>
                <div className="row">
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="evidence-number">{label}</span>
                  <a className="row-title" href={item.url} {...external}>
                    {item.title}<span className="sr-only"> (opens GitHub in a new tab)</span>
                  </a>
                  <span className={`badge evidence-state is-${item.state}`}>
                    <span aria-hidden="true" />{stateText[item.state]}<span className="sr-only"> {kindText[item.kind]}</span>
                  </span>
                  {item.author && <span className="row-meta">{item.author}</span>}
                  {linked.has(item.number) ? (
                    <span className="badge">Linked</span>
                  ) : (
                    <form action={linkAction}>
                      <input type="hidden" name="reference" value={label} />
                      <button className="button secondary" type="submit" disabled={linking} aria-label={`Link ${label}`}>Link</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ))}
    </>
  );
}

/** Renders a pull request's totals with its commits, which open on demand. */
function PullRequestCommits({ item, changes }: { item: Evidence; changes: string | null }) {
  const timeZone = useTimeZone();
  const commits = item.commits ?? [];
  const total = item.commitCount ?? commits.length;
  const summary = `${total === 1 ? "1 commit" : `${total} commits`}${changes ? `, ${changes}` : ""}`;
  if (commits.length === 0) return <p className="evidence-changes">{summary}</p>;
  return (
    <details className="evidence-commits">
      <summary>{summary}</summary>
      <ol aria-label={`Commits in #${item.number}`}>
        {commits.map(commit => (
          <li key={commit.sha}>
            <span className="evidence-number">{commit.sha.slice(0, 7)}</span>
            <a href={commit.url} {...external}>{commit.message}<span className="sr-only"> (opens GitHub in a new tab)</span></a>
            <span className="row-meta">
              {commit.author ? `${commit.author} · ` : ""}<time dateTime={commit.date}>{formatDate(commit.date, timeZone)}</time>
            </span>
          </li>
        ))}
      </ol>
      {total > commits.length && <p className="muted">Showing the first {commits.length} of {total} commits.</p>}
    </details>
  );
}

/**
 * Renders the check results of a commit, or of a pull request's latest commit: a one-line count,
 * and on demand every run of each check with its result in words, when it finished (or started,
 * while running), and a link to its log. A run that a re-run replaced is listed before it and
 * marked "Earlier run" (ADR-063). Renders nothing for issues.
 */
function Checks({ item }: { item: Evidence }) {
  const timeZone = useTimeZone();
  const summary = checkSummary(item);
  if (!summary) return null;
  const checks = item.checks ?? [];
  if (checks.length === 0) return <p className="evidence-changes">{summary}</p>;
  const total = Math.max(item.checkCount ?? 0, checks.length);
  return (
    <details className="evidence-commits">
      <summary>{summary}</summary>
      <ul aria-label={`Checks for ${evidenceLabel(item)}`}>
        {checks.map((check, index) => (
          <li key={`${check.kind}-${check.name}-${index}`} className={check.superseded ? "is-superseded" : undefined}>
            <span className={`check-result is-wide is-${check.result}`}><span aria-hidden="true" />{resultText[check.result]}</span>
            {check.url
              ? <a href={check.url} {...external}>{check.name}<span className="sr-only"> (opens its log on GitHub in a new tab)</span></a>
              : <span className="check-name">{check.name}</span>}
            {check.superseded && <span className="badge">Earlier run</span>}
            {check.completedAt
              ? <span className="row-meta">Finished <time dateTime={check.completedAt}>{formatDateTime(check.completedAt, timeZone)}</time></span>
              : check.startedAt && <span className="row-meta">Started <time dateTime={check.startedAt}>{formatDateTime(check.startedAt, timeZone)}</time></span>}
          </li>
        ))}
      </ul>
      {total > checks.length && <p className="muted">Showing the first {checks.length} of {total} checks.</p>}
    </details>
  );
}

/**
 * Renders which linked commits and pull requests a release contains: a one-line count, and each
 * change with the outcome in words on demand. Renders nothing when there is nothing to compare.
 */
function ReleaseContents({ release, evidence }: { release: Evidence; evidence: Evidence[] }) {
  const { summary, rows } = releaseContents(release, evidence);
  if (!summary) return <p className="evidence-changes">No linked commits or pull requests to compare with this release</p>;
  return (
    <details className="evidence-commits">
      <summary>{summary}</summary>
      <ul aria-label={`Linked changes in ${release.tag}`}>
        {rows.map(({ item, status }) => (
          <li key={item.id}>
            <span className={`check-result is-wide ${status === "included" ? "is-passed" : ""}`}><span aria-hidden="true" />{releaseStatusText[status]}</span>
            <span className="evidence-number">{evidenceLabel(item)}</span>
            <span className="check-name">{item.title}</span>
          </li>
        ))}
      </ul>
      <p className="muted">Included means the commit is in the history of the release&apos;s tag on GitHub.</p>
    </details>
  );
}

/** Renders the field for adding a link. Remounted after each successful link, which clears it. */
function LinkForm({ action, pending, state, repository }: {
  action: (formData: FormData) => void;
  pending: boolean;
  state: { reference: string; error: string | null };
  repository: string;
}) {
  const [reference, setReference] = useState(state.reference);
  return (
    <form className="evidence-link" action={action} aria-label="Link evidence">
      <div className="field">
        <label htmlFor="evidence-reference">Link an issue, pull request, commit, or release from {repository}</label>
        <div className="evidence-link-row">
          <input id="evidence-reference" name="reference" type="text" autoComplete="off" required maxLength={EVIDENCE_REFERENCE_MAX}
            placeholder="42, a commit SHA, a release tag, or a GitHub link" value={reference} onChange={event => setReference(event.target.value)}
            aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "evidence-reference-error" : undefined} />
          <button className="button" type="submit" disabled={pending}>{pending ? "Linking..." : "Link"}</button>
        </div>
        {state.error && <p id="evidence-reference-error" role="alert" className="notice notice-error">{state.error}</p>}
      </div>
    </form>
  );
}

/**
 * Shown while a refresh still runs in the background (ADR-096): asks every few seconds whether it
 * is done, then reloads the page's data and shows why nothing was saved, if it wasn't.
 */
function RefreshProgress({ projectId, requirementId }: { projectId: string; requirementId: string }) {
  const router = useRouter();
  const [finished, setFinished] = useState<{ error: string | null } | null>(null);
  useEffect(() => {
    if (finished) return;
    let stopped = false;
    const timer = setInterval(async () => {
      const state = await evidenceRefreshState(projectId, requirementId);
      if (stopped || state.updating) return;
      stopped = true;
      clearInterval(timer);
      setFinished({ error: state.error });
      router.refresh();
    }, REFRESH_PROGRESS_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [finished, projectId, requirementId, router]);
  if (!finished) return <p className="notice" role="status">Still reading GitHub. This page updates when it&apos;s done.</p>;
  return finished.error ? <p role="alert" className="notice notice-error">{finished.error}</p> : null;
}

const REFRESH_PROGRESS_MS = 3_000;
