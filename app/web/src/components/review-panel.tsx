"use client";

import Link from "next/link";
import { useTimeZone } from "@/components/time-zone";
import { startTransition, useActionState, useState } from "react";
import { recordReview, type ReviewFormState } from "@/app/projects/review-actions";
import { criteriaVersionText } from "@/lib/criteria-versions";
import { formatDate } from "@/lib/projects";
import { decisionsFor, decisionText, REVIEW_NOTE_MAX, reviewedText, reviewOutdated, type Review } from "@/lib/reviews";

const choiceText = { accepted: "Accept", rejected: "Reject", more_evidence: "Request more evidence" } as const;

/**
 * Renders the decisions recorded on a requirement: the current one with who made it, their note,
 * and what they reviewed; a notice when the requirement or its evidence has changed since; and
 * earlier decisions on demand. `canReview` is true when the viewer may record a decision: the
 * requirement and project are active and their team role is not Observer. The requirement's author
 * may reject it or ask for more evidence but not accept it (ADR-083); `isAuthor` leaves Accept out.
 * Each decision names the acceptance-criteria version it was made against and links to it, and a
 * decision on earlier criteria than `criteriaVersion` says that the requirement needs review (ADR-051).
 */
export function ReviewPanel({ projectId, requirementId, version, criteriaVersion, reviews, evidenceIds, people, canReview, isAuthor = false }: {
  projectId: string;
  requirementId: string;
  version: number;
  /** The current acceptance-criteria version, or null when it was not recorded. */
  criteriaVersion: number | null;
  reviews: Review[];
  evidenceIds: string[];
  /** Names of the project's members by user ID. */
  people: Record<string, string>;
  canReview: boolean;
  /** Whether the viewer wrote the requirement, so may not accept it (ADR-083). */
  isAuthor?: boolean;
}) {
  const [state, action, pending] = useActionState(recordReview.bind(null, projectId, requirementId, version), { errors: null, recorded: 0 });
  const [current, ...earlier] = reviews;
  const outdated = current ? reviewOutdated(current, version, evidenceIds) : null;
  const criteriaHref = `/projects/${projectId}/requirements/${requirementId}/criteria`;
  const earlierCriteria = current?.criteriaVersion != null && criteriaVersion !== null && current.criteriaVersion !== criteriaVersion
    ? current.criteriaVersion : null;

  return (
    <>
      {current ? (
        <div className="side-card review-current">
          <Decision review={current} people={people} criteriaHref={criteriaHref} />
          <details className="evidence-commits">
            <summary>{reviewedText(current)}</summary>
            {current.evidence.length > 0 && (
              <ul aria-label="Evidence reviewed">
                {current.evidence.map(link => (
                  <li key={link.id}>
                    <span className="evidence-number">{link.label}</span>
                    <span className="check-name">{link.title}</span>
                    {link.state && <span className="row-meta">{link.state}</span>}
                  </li>
                ))}
              </ul>
            )}
            <p className="muted">This is what was linked when the decision was made.</p>
          </details>
        </div>
      ) : (
        <p className="muted">No decision has been recorded yet.</p>
      )}
      {earlierCriteria !== null ? (
        <p className="notice notice-warning" role="status">
          <strong>Needs review.</strong> The acceptance criteria changed after this decision (version {earlierCriteria} → {criteriaVersion}).
          The decision applies to <Link href={`${criteriaHref}/${earlierCriteria}`}>criteria version {earlierCriteria}</Link>, not to the current criteria.
          {outdated?.evidence && " The evidence has changed since too."}
        </p>
      ) : outdated && (outdated.version || outdated.evidence) && (
        <p className="notice" role="status">
          {outdated.version && "This decision was made on an earlier version of the requirement. "}
          {outdated.evidence && "The evidence has changed since this decision. "}
          It needs a new review.
        </p>
      )}
      {earlier.length > 0 && (
        <details className="review-history">
          <summary>{earlier.length === 1 ? "1 earlier decision" : `${earlier.length} earlier decisions`}</summary>
          <ol aria-label="Earlier decisions">
            {earlier.map(review => (
              <li key={review.id}>
                <Decision review={review} people={people} criteriaHref={criteriaHref} />
                <p className="muted">{reviewedText(review)}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {canReview && <ReviewForm key={state.recorded} action={action} pending={pending} state={state} isAuthor={isAuthor} />}
    </>
  );
}

/** Renders one decision: what was decided, by whom, when, against which criteria version, and their note. */
function Decision({ review, people, criteriaHref }: { review: Review; people: Record<string, string>; criteriaHref: string }) {
  const timeZone = useTimeZone();
  return (
    <>
      <p className="review-decision">
        <span className={`badge review-badge is-${review.decision}`}><span aria-hidden="true" />{decisionText[review.decision]}</span>
        <span className="muted">
          by {people[review.decidedBy] ?? "a former member"} on <time dateTime={review.decidedAt}>{formatDate(review.decidedAt, timeZone)}</time>
        </span>
        {review.criteriaVersion === null
          ? <span className="muted">{criteriaVersionText(null)}</span>
          : <Link className="review-criteria" href={`${criteriaHref}/${review.criteriaVersion}`}>Against criteria version {review.criteriaVersion}</Link>}
      </p>
      {review.note && <p className="review-note">{review.note}</p>}
    </>
  );
}

/** Renders the form for a new decision. Remounted after each recorded decision, which clears it. */
function ReviewForm({ action, pending, state, isAuthor }: {
  action: (formData: FormData) => void; pending: boolean; state: ReviewFormState; isAuthor: boolean;
}) {
  const [decision, setDecision] = useState("");
  const [note, setNote] = useState("");
  const errors = state.errors;
  return (
    // Submitted by hand: a form action would reset the form, and with it the chosen decision, after a refused attempt.
    <form className="review-form" aria-label="Record a decision" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }}>
      {errors?.form && <p role="alert" className="notice notice-error">{errors.form}</p>}
      <fieldset aria-describedby={errors?.decision ? "review-decision-error" : undefined}>
        <legend>Your decision</legend>
        {isAuthor && (
          <p className="muted" id="review-author-note">
            You wrote this requirement, so another member has to accept it. You can still reject it or ask for more evidence.
          </p>
        )}
        <div className="review-choices">
          {decisionsFor(isAuthor).map(value => (
            <label key={value}>
              <input type="radio" name="decision" value={value} required checked={decision === value} onChange={() => setDecision(value)} />
              {choiceText[value]}
            </label>
          ))}
        </div>
        {errors?.decision && <p id="review-decision-error" role="alert" className="notice notice-error">{errors.decision}</p>}
      </fieldset>
      <div className="field">
        <label htmlFor="review-note">Note{decision && decision !== "accepted" ? "" : " (optional)"}</label>
        <textarea id="review-note" name="note" rows={3} maxLength={REVIEW_NOTE_MAX} value={note} onChange={event => setNote(event.target.value)}
          aria-invalid={errors?.note ? true : undefined} aria-describedby={errors?.note ? "review-note-error" : undefined} />
        {errors?.note && <p id="review-note-error" role="alert" className="notice notice-error">{errors.note}</p>}
      </div>
      <div className="form-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Recording..." : "Record decision"}</button>
      </div>
    </form>
  );
}
