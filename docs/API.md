# SpecThread API for the web app

The ASP.NET Core API in app/api owns product data and its rules (ADR-002, ADR-040).
This page summarizes the contract. The authoritative schema is the OpenAPI document,
served in Development at `/openapi/v1.json`.

## Calling the API from Next.js

Call it from server code only (server components, server actions, route handlers):

```ts
import { apiFetch } from "@/lib/api";

const response = await apiFetch("/projects");
if (!response.ok) { /* handle 400, 403, 404, 409 below */ }
const projects: Project[] = await response.json();

await apiFetch(`/projects/${projectId}/requirements`, {
  method: "POST",
  body: JSON.stringify({ title, description, acceptanceCriteria }),
});
```

`apiFetch` exchanges the user's Better Auth session for a short-lived JWT and sends it
as `Authorization: Bearer <token>`. It needs `SPECTHREAD_API_URL` (server-only; see
app/web/.env.example). For local development run the API with
`dotnet run --project app/api --urls http://localhost:5000`, with `Auth__Issuer` set to
the web origin (`http://localhost:3000`) and `ConnectionStrings__Database` configured
(docs/DATABASE.md). Do not call the API from client components; there is no CORS.

## Endpoints

All endpoints require a signed-in user (401 otherwise). "Member" means the user belongs
to the project's team in any role; non-members get 404 as if the project did not exist.
"Editor" means a member whose team role is Owner, Admin, or Member; Reviewers and
Observers get 403 with "Your role on this team can read this project but not change it."
(ADR-058). Recording a decision needs any role except Observer.

| Method | Path | Who | Body | Success |
|---|---|---|---|---|
| GET | `/projects` | any user | | 200 `Project[]` (active only, by name) |
| POST | `/projects` | team Owner/Admin with completed onboarding | `{ name, teamId }` | 201 `Project` in that team |
| GET | `/projects/{projectId}` | member | | 200 `Project` (archived included) |
| PATCH | `/projects/{projectId}` | team Owner/Admin | `{ name }` | 200 `Project` |
| POST | `/projects/{projectId}/archive` | team Owner/Admin | | 200 `Project` (idempotent) |
| POST | `/projects/{projectId}/restore` | team Owner/Admin | | 200 `Project` (idempotent) |
| GET | `/projects/{projectId}/settings/history` | member | | 200 `ProjectEvent[]` for the project, newest first, including archived projects (ADR-091) |
| GET | `/teams/{teamId}/projects` | team member | query `archived=true` for archive; default false | 200 `Project[]`, by name then ID |
| GET | `/projects/{projectId}/requirements` | member | query `archived=true` for archived only; default active only; `milestone=` for one label | 200 `RequirementSummary[]` (oldest first) |
| POST | `/projects/{projectId}/requirements` | editor | `{ title, description?, acceptanceCriteria, documentIds?, milestone? }` | 201 `Requirement` |
| GET | `/requirements/{requirementId}` | member | | 200 `Requirement` |
| PUT | `/requirements/{requirementId}` | editor | `{ title, description?, acceptanceCriteria, documentIds?, version, confirmCriteriaChange? }` | 200 `Requirement` (409 `accepted_criteria_change`) |
| GET | `/requirements/{requirementId}/criteria-versions` | member | | 200 `CriteriaVersion[]` (newest first) |
| GET | `/requirements/{requirementId}/criteria-versions/{number}` | member | | 200 `CriteriaVersion` |
| PUT | `/requirements/{requirementId}/milestone` | editor | `{ milestone }` (null or empty clears) | 200 `{ milestone }` |
| GET | `/projects/{projectId}/milestones` | member | | 200 `string[]` (labels on active requirements, in order) |
| GET | `/requirements/{requirementId}/follow-ups` | member | | 200 `FollowUps` |
| POST | `/requirements/{requirementId}/follow-ups` | editor | `{ originalRequirementId }` | 201 `FollowUpLink` |
| DELETE | `/requirements/{requirementId}/follow-ups/{originalRequirementId}` | editor | | 204 |
| GET | `/requirements/{requirementId}/events` | member | | 200 `RequirementEvent[]`, newest first (ADR-065) |
| GET | `/projects/{projectId}/audit` | member | | 200 `AuditEntry[]`, the newest 200 across the project, including its settings changes (ADR-065, ADR-091) |
| GET | `/projects/{projectId}/releases` | member | | 200 `ProjectRelease[]`, newest deployment first (ADR-066) |
| POST | `/projects/{projectId}/releases` | Owner, Admin, Member | `{ tag, environment, deployedOn }` | 201 `ProjectRelease` (400 on a field, including a tag GitHub has no published release for; 409 without a repository, archived, already recorded for that environment, more than 300 changes to compare, or the repository changing; 502/503 GitHub) |
| GET | `/releases/{releaseId}` | member | | 200 `ProjectRelease`. Linking a change, confirming a suggestion, and refreshing a requirement (by hand or from a webhook) also ask GitHub about changes a recorded release hasn't been compared with yet, such as a pull request merged since, and add only those answers, updating `compared` and `comparedAt`; a failure there is logged and never fails the link or refresh (ADR-095) |
| POST | `/releases/{releaseId}/refresh` | Owner, Admin, Member | | 200 `ProjectRelease`, compared again with every change linked now, keeping included changes since removed (409 archived, no repository, or a different repository) |
| GET | `/projects/{projectId}/verification` | member | | 200 `VerificationSettings` (ADR-070) |
| PUT | `/projects/{projectId}/verification` | team Owner, Admin | `{ workflow, branch }` | 200 `VerificationSettings` once GitHub confirms the workflow exists and is active (400 on a field; 409 no repository, disabled, archived) |
| DELETE | `/projects/{projectId}/verification` | team Owner, Admin | | 204; recorded runs stay |
| GET | `/projects/{projectId}/verification/runs` | member | | 200 `{ runs: ProjectVerificationRun[], more }`, newest first across the project's requirements, at most 100 (ADR-089) |
| GET | `/projects/{projectId}/verification/runs/{runId}` | member | | 200 `ProjectVerificationRun`; 404 when the run isn't in this project |
| POST | `/github/webhooks` | anonymous; signed by GitHub | the GitHub App's webhook delivery | 202 (refreshes are queued; other events and unlinked items are ignored), 400 when the body isn't JSON, 401 without a valid `X-Hub-Signature-256`, 413 over 1 MB, 503 when `GitHub:WebhookSecret` isn't set (ADR-086) |
| GET | `/requirements/{requirementId}/verification-runs` | member | | 200 `VerificationRun[]`, newest first, at most 50 |
| POST | `/requirements/{requirementId}/verification-runs` | Owner, Admin, Member | (body ignored) | 201 `VerificationRun` with status `requested`; 409 not set up, set up for another repository, a run still unfinished, archived, or GitHub refused to start it (kept as `not_started`); 502/503 GitHub |
| POST | `/requirements/{requirementId}/verification-runs/refresh` | Owner, Admin, Member | | 200 `VerificationRun[]` after reading unfinished runs from GitHub; a run still `requested` 30 minutes after it was requested and not listed by GitHub becomes `completed` with result `not_started` (ADR-094); 409 archived requirement or project |
| GET | `/projects/{projectId}/export?milestone=` | member, any role | | 200 `ProjectExport`: active requirements, or one milestone's (ADR-068) |
| GET | `/requirements/{requirementId}/comments` | member | | 200 `Comments` |
| POST | `/requirements/{requirementId}/comments` | member, any role | `{ body, parentId? }` | 201 `Comment` (409 when archived or the parent was deleted) |
| PATCH | `/requirements/{requirementId}/comments/{commentId}` | the comment's author | `{ body }` | 200 `Comment` (409 when archived or deleted) |
| DELETE | `/requirements/{requirementId}/comments/{commentId}` | the author, team Owner/Admin | | 204 (404 once deleted; 409 when archived) |
| POST | `/requirements/{requirementId}/archive` | editor | | 200 `Requirement` (idempotent) |
| POST | `/requirements/{requirementId}/restore` | editor | | 200 `Requirement` (idempotent; 409 in an archived project) |
| GET | `/projects/{projectId}/members` | member | | 200 `ProjectMember[]` (owner first, then by name) |
| POST | `/projects/{projectId}/members` | member | | 410 (retired) |
| DELETE | `/projects/{projectId}/members/{userId}` | member | | 410 (retired) |

| POST | `/github/repositories` | any user | `{ githubToken }` | 200 `{ installUrl, repositories: AvailableRepository[], truncated }` |
| GET | `/projects/{projectId}/repository` | member | | 200 `{ repository: ProjectRepository \| null }` |
| PUT | `/projects/{projectId}/repository` | team Owner/Admin | `{ installationId, repositoryId, githubToken }` | 200 `{ repository: ProjectRepository }` |
| DELETE | `/projects/{projectId}/repository` | team Owner/Admin | | 204 (idempotent) |
| GET | `/projects/{projectId}/repository/unlinked` | member | | 200 `{ repository, checked, items: UnlinkedItem[] }` (recently updated issues and pull requests no active requirement links, newest first, of at most 50; ADR-087); 409 without a repository |
| GET | `/projects/{projectId}/repository/sync` | member | | 200 `{ repository, lastDeliveryAt, failuresLast24Hours, events, more }`: the connected repository's owner/name (or null), when GitHub last sent a webhook delivery about it, how many background refreshes failed in the last 24 hours, and the newest 100 records of the last 14 days, newest first. Each record is a delivery (`gitHubEvent`, `refreshes`, result `received`, `queued`, or `dropped`) or a background refresh of a requirement's links (`refresh`) or verification runs (`verification_refresh`) with result `saved` or `failed` and a `failure` name (ADR-102) |

| GET | `/requirements/{requirementId}/evidence` | member | | 200 `Evidence[]` (oldest first by GitHub's created time) |
| GET | `/requirements/{requirementId}/evidence/search` | member | query `q`: words from a title | 200 `{ items: EvidenceSearchItem[] }` (at most 20) |
| GET | `/requirements/{requirementId}/evidence/history` | member | | 200 `EvidenceEvent[]` (newest first) |
| GET | `/requirements/{requirementId}/evidence/suggestions` | member | | 200 `EvidenceSuggestion[]` (undecided, by number) |
| POST | `/requirements/{requirementId}/evidence/suggestions/scan` | editor | | 200 `EvidenceSuggestion[]` |
| POST | `/requirements/{requirementId}/evidence/suggestions/{suggestionId}/confirm` | editor | | 201 `Evidence` (`source: "suggested"`) |
| POST | `/requirements/{requirementId}/evidence/suggestions/{suggestionId}/reject` | editor | | 204 |
| POST | `/requirements/{requirementId}/evidence/{evidenceId}/move` | editor | `{ targetRequirementId }` | 200 `Evidence` |
| POST | `/requirements/{requirementId}/evidence` | editor | `{ reference }` | 201 `Evidence` |
| POST | `/requirements/{requirementId}/evidence/refresh` | editor | | 200 `Evidence[]` |
| POST | `/requirements/{requirementId}/evidence/refresh?background=true` | editor | | 202 `EvidenceRefreshStatus`: the same refresh, queued on the background worker (ADR-096); 409 when the queue is full, besides the refusals above |
| GET | `/requirements/{requirementId}/evidence/refresh` | member | | 200 `{ updating, finishedAt, problem: { status, detail } \| null }`: whether a refresh asked for in the background hasn't finished, and how the last one ended, with the status and detail the direct refresh would answer (ADR-096) |
| DELETE | `/requirements/{requirementId}/evidence/{evidenceId}` | editor | | 204 |
| GET | `/requirements/{requirementId}/reviews` | member | | 200 `Review[]` (newest first) |
| POST | `/requirements/{requirementId}/reviews` | member except Observer | `{ decision, note?, version }` | 201 `Review` (403 when the requirement's author sends `accepted`, ADR-085) |
| GET | `/projects/{projectId}/documents` | member | | 200 `Document[]` (active only, newest first) |
| POST | `/projects/{projectId}/documents` | editor | multipart: `file`, optional `title` | 201 `Document` |
| GET | `/documents/{documentId}` | member | | 200 `Document` (archived included) |
| GET | `/documents/{documentId}/content` | member | | 200 file bytes, as an attachment |
| POST | `/documents/{documentId}/archive` | editor | | 200 `Document` (idempotent) |

Documents (ADR-047) are PDF, DOC, or DOCX files of at most 4 MiB. The API checks the
file's leading bytes against its extension and stores the content type for that
extension. A missing title becomes the file name without its extension. Upload with
`apiFetch(path, { method: "POST", body: formData })`; `apiFetch` sets a JSON content type
only for string bodies. Downloads stay available for archived documents and projects; the
web serves them, read in full, through `/projects/{projectId}/documents/{documentId}/download`.

`reference` is an issue or pull request number (`42` or `#42`), a commit SHA of 7 to
40 hex digits, a release tag, or the github.com address of any of them, in the
project's connected repository (ADR-033, ADR-034, ADR-037). It is read in that order:
digits alone are a number, 7 to 40 hex digits are a SHA, and any other text without
spaces is a release tag, so a tag that looks like a number or a SHA must be given as
its release address. The API reads the
item from GitHub before saving. Unknown items and links to another repository are 400
on `reference`. Refresh re-reads issues, pull requests, and releases, the check
results of pull requests and commits (ADR-035), and what each release contains; a
commit itself is not re-read. `source` in the
request is ignored: links made through this endpoint are always `manual` (ADR-036).
409 carries the reason in `detail`: already linked, 50 links reached, no repository
connected, the app uninstalled, an archived requirement or project, or the evidence
or connected repository changed while GitHub was being read (reload and retry). 502
and 503 mean the same as for repositories.

Search (ADR-054) finds issues and pull requests of the connected repository whose
titles contain every word of `q` (1 to 200 characters, at most 10 words; quotes are
ignored), through GitHub's search API. Each word is searched for as text, so a
qualifier such as `repo:` in `q` cannot reach another repository; results from any
other repository are dropped. It links nothing: link a result by its number. An empty
`q`, or one of more than 10 words, is 400 on `q` (words are never dropped); no repository connected is 409; 502 and 503 as above, including
GitHub's search rate limit. Linking and unlinking each add an `EvidenceEvent`, which
stays after the link is removed; refresh adds none.

Suggestions (ADR-056) are pull requests of the connected repository whose description
closes an issue linked to the requirement (close, fix, or resolve in GitHub's forms,
before `#N`, `owner/name#N`, or the issue's address). Scan and refresh bring the undecided
ones up to date, and answer 409 if the linked issues change while GitHub is read. They are not evidence: no evidence list, count, review, or Evidence
complete includes them. Confirm links the pull request as GitHub reports it now; reject
keeps it from being suggested again, though it can still be linked by hand. Either adds an
`EvidenceEvent`. A suggestion decided already, or a pull request gone from GitHub, is
409, as are no repository connected and an archived requirement or project; 502 and 503
as above. Linking a suggested pull request by hand removes its suggestion.

Move takes a link to another active requirement of the project in one step. The link
keeps its ID, `linkedBy` and `linkedAt` become the mover and now, and `source` becomes
`manual`. Each requirement gets an `EvidenceEvent`, and decisions on both become
`outdated`. A target that is missing, the same requirement, or in another project is 400 on
`targetRequirementId`. An archived target, the item already linked there, 50 links there,
no repository connected, or the link or the target's links changing during the move is
409. A pull request moved away is not suggested again for that requirement; a decision
already made on it stays as it was.

Link and refresh read GitHub first and only then take the team lock and save, so a
large refresh may take tens of seconds; the web app allows these two calls 55 seconds
(ADR-048). Every evidence, review, and repository write serializes with archiving
and membership changes in the project's team, like requirement writes.

`githubToken` is the signed-in user's own GitHub token for the SpecThread GitHub App
(ADR-032). In the web app use `gitHubAccess()` from `@/lib/github-data`; never send
the token to the browser. The API uses it for that request only. A token GitHub
rejects is 400 on `githubToken`; a repository GitHub does not show that user through
that installation is 400 on `repositoryId`; an installation the app can no longer act
on is 400 on `installationId`. GitHub being unreachable is 502. Missing or rejected
app credentials are 503.

Every team member can read every project. Owners, Admins, and Members edit its
requirements, documents, and links; Reviewers also record decisions; Observers only
read (ADR-058). Only the team Owner/Admin manage projects. `teamId` is required on creation and immutable on
rename. Missing/empty IDs return 400 field errors; unknown/inaccessible teams return
404, and a Member, Reviewer, or Observer receives 403. Project membership reads reflect team
members. Legacy POST/DELETE membership routes return 410 with
`code: "team_membership_required"` after membership checking; outsiders still receive
404. These routes never add or remove a team member. Joins require invitation acceptance.

A requirement needs a title and at least one acceptance criterion: an empty or missing
`acceptanceCriteria` is 400 on that field, on create and on save. `PUT` replaces the
requirement: send the full criteria list in display order, the full `documentIds` list
(omitting it unlinks every document), and the `version` you loaded. Criteria get new IDs on
every save; a document that stays linked keeps its `linkedBy` and `linkedAt` (ADR-049).
`documentIds` holds at most 20 distinct IDs of documents in the requirement's own project.
A document can be newly linked only while it is active; one archived after it was linked
stays linked. Anything else is 400 on `documentIds`.

Every saved change to the ordered, trimmed criteria texts adds a criteria version;
creating writes version 1 (ADR-051). When the latest decision accepted the current
criteria version, a `PUT` that changes the criteria is 409 with
`code: "accepted_criteria_change"` and `acceptedCriteriaVersion`, and changes nothing,
unless it sends `confirmCriteriaChange: true`. The decision then stays as it was, and the
list reports `review.criteriaChanged`.

A requirement has at most one `milestone` label of up to 100 characters (ADR-053);
longer is 400 on `milestone`. Setting it through `/milestone` does not change the version
or `updatedBy`. `?milestone=` matches the trimmed label exactly. A follow-up link
(ADR-052) needs an active requirement of the same project, other than itself and not
already following it up; it is 400 on `originalRequirementId` otherwise, and at most 20
per requirement. A link that exists already, or an archived requirement or project, is
409. Links do not change the version.

Create and every save set `updatedBy` to the caller and `updatedAt` to now (ADR-050).
An archived requirement stays readable but refuses saves, evidence changes, and review
decisions with 409 until it is restored. Restoring is not an edit: it keeps the
version, `updatedBy`, `updatedAt`, and the recorded decisions. Neither archive nor
restore is possible while the project is archived (409).

## Shapes

```ts
type Project = {
  id: string; name: string; ownerUserId: string; createdAt: string; archivedAt: string | null;
  teamId: string; teamName: string; teamRole: "owner" | "admin" | "member" | "reviewer" | "observer"; requirementCount: number;
};
type RequirementSummary = {
  id: string; projectId: string; title: string; version: number;
  createdAt: string; updatedAt: string; archivedAt: string | null;
  // How many evidence links of any kind the requirement has. Only on the list.
  evidenceCount: number;
  // The latest decision, or null. Only on the list; a requirement's page reads /reviews.
  // criteriaChanged: the criteria changed after it, so it needs review (ADR-051).
  review: { decision: Decision; decidedBy: string; decidedAt: string; outdated: boolean;
    criteriaChanged: boolean; criteriaVersion: number | null } | null;
  milestone: string | null; // ADR-053
  criteriaVersion: number | null; // the current criteria version; null only for one created during a deploy
  // Whether the evidence meets the team's Evidence complete rule, and the parts it does not
  // meet, in this order (ADR-057). evidenceComplete is true exactly when evidenceMissing is empty.
  evidenceComplete: boolean;
  evidenceMissing: ("issue" | "merged_pull_request" | "passing_checks" | "release")[];
  // Only on the list (ADR-067): numbers of its linked pull requests that another requirement of
  // the same project (archived ones included) also links, from the same repository, ascending.
  sharedPullRequests: number[];
};
type CriteriaVersion = { number: number; criteria: string[]; createdBy: string; createdAt: string };
type FollowUpLink = { requirementId: string; title: string; archivedAt: string | null; linkedBy: string; linkedAt: string };
type FollowUps = {
  followUpOf: FollowUpLink[]; // requirements this one follows up, by title
  followedUpBy: FollowUpLink[]; // requirements that follow this one up, by title
  // Every link added or removed that touches this requirement, newest first. requirementId is the follow-up.
  history: { id: string; requirementId: string; requirementTitle: string; originalRequirementId: string;
    originalTitle: string; action: "added" | "removed"; actor: string; occurredAt: string }[];
};
// A comment, or a reply when parentId is set; replies are one level deep (ADR-059). body is
// trimmed, 1 to 5,000 characters, without NUL characters (400), and "" once deleted. Comments never change the requirement.
type Comment = { id: string; parentId: string | null; authorId: string; body: string; createdAt: string;
  editedAt: string | null; deletedAt: string | null; deletedBy: string | null };
type Comments = {
  comments: Comment[]; // oldest first, deleted ones included
  // Every comment created, edited, or deleted, newest first; earlier text is not kept.
  // parentId and authorId describe the comment, actor who made the change.
  history: { id: string; commentId: string; parentId: string | null; authorId: string;
    action: "created" | "edited" | "deleted"; actor: string; occurredAt: string }[];
};
// A recorded change to a requirement itself (ADR-065). Records are only ever added; no endpoint
// edits or deletes them. version is the requirement's version after the change. changes names what
// an edit changed ([] for a save that changed nothing); null when it was not recorded (an edit
// made before the record existed). milestone is set only for "milestone_set". Times are UTC.
type RequirementEvent = {
  id: string; requirementId: string;
  action: "created" | "edited" | "archived" | "restored" | "milestone_set" | "milestone_cleared";
  version: number | null; changes: ("title" | "description" | "criteria" | "documents")[] | null;
  milestone: string | null; actor: string; occurredAt: string;
};
// A project settings change (ADR-091). Names are set on renames and the repository's full name
// on connects and disconnects. actorName is the account's current display name.
type ProjectChange = {
  actorName: string; oldName: string | null; newName: string | null; repository: string | null;
};
type ProjectEvent = {
  id: string; actor: string; occurredAt: string; projectChange: ProjectChange;
  action: "created" | "renamed" | "archived" | "restored" | "connected" | "disconnected";
};
// One entry of a project's audit trail. area says which record it comes from; action is that
// record's own action (for "decision", the decision). Comment activity has no comment text.
type AuditEntry = {
  id: string; requirementId: string | null; requirementTitle: string | null; // null for project_settings
  area: "requirement" | "evidence" | "decision" | "follow_up" | "comment" | "project_settings";
  action: string; actor: string; occurredAt: string;
  version: number | null;            // requirement: version after the change; decision: version decided on
  changes: RequirementEvent["changes"]; milestone: string | null; // requirement
  label: string | null; title: string | null; // evidence: the link as it was
  otherRequirementTitle: string | null; // evidence moves: the other side; follow_up: the original requirement
  projectChange: ProjectChange | null; // ADR-091; absent on older API responses
};
// A published GitHub release recorded as deployed to an environment (ADR-066). tag, name, url,
// sha, author, prerelease, and publishedAt are GitHub's. environment is 1 to 50 characters;
// deployedOn is a calendar date (YYYY-MM-DD, not after tomorrow in UTC). requirements lists those
// with a linked commit or merged pull request the release's history includes, as compared at
// comparedAt (compared changes in all); changes linked later count after a refresh.
// formerRequirements lists those whose included change has since been removed or moved away,
// named from the link history (ADR-078); they don't count toward Evidence complete, and a
// refresh keeps the answer for an included change that has since been removed.
type ProjectRelease = {
  id: string; projectId: string; tag: string; name: string; url: string; sha: string; author: string | null;
  prerelease: boolean; publishedAt: string; environment: string; deployedOn: string;
  recordedBy: string; recordedAt: string; comparedAt: string; compared: number;
  requirements: ReleaseRequirement[]; formerRequirements: ReleaseRequirement[];
};
type ReleaseRequirement = { id: string; title: string; archivedAt: string | null;
  changes: { evidenceId: string; kind: "commit" | "pull_request"; label: string; title: string }[] };
// The project's predefined verification (ADR-070). current is false when it was set up for a
// repository that is no longer connected; it must then be set up again before it can run.
type VerificationSettings = { configured: boolean; workflow: string | null; branch: string | null;
  configuredBy: string | null; configuredAt: string | null; current: boolean };
// One run. status: "requested" (started, not yet listed by GitHub), "running", "completed".
// result is set exactly when completed. url is the run's page on GitHub, with its logs.
type VerificationRun = { id: string; requirementId: string; workflow: string; branch: string;
  status: "requested" | "running" | "completed";
  result: "passed" | "failed" | "cancelled" | "skipped" | "neutral" | "not_started" | null;
  url: string | null; requestedBy: string; requestedAt: string; startedAt: string | null;
  completedAt: string | null; checkedAt: string | null };
// A run with its requirement, as a project lists it (ADR-089).
type ProjectVerificationRun = { run: VerificationRun; requirementTitle: string; requirementArchived: boolean };
// What a PDF export contains (ADR-068). Active requirements only, oldest first; milestone is the
// trimmed filter, or null for all. latestDecision names the reviewer (not an ID) so the PDF
// reads on its own; outdated and criteriaChanged as on the requirement list.
type ProjectExport = {
  projectId: string; projectName: string; milestone: string | null; generatedAt: string;
  requirements: { id: string; title: string; milestone: string | null; criteriaVersion: number | null;
    acceptanceCriteria: string[]; evidenceComplete: boolean;
    evidenceMissing: ("issue" | "merged_pull_request" | "passing_checks" | "release")[];
    latestDecision: { decision: Decision; note: string; reviewerName: string; decidedAt: string;
      outdated: boolean; criteriaChanged: boolean } | null }[];
};
type Decision = "accepted" | "rejected" | "more_evidence";
type Review = {
  id: string; requirementId: string; decision: Decision; note: string;
  requirementVersion: number; // the version the reviewer saw
  criteriaVersion: number | null; // the criteria version it was made against; null when not recorded (ADR-051)
  // The evidence links as they were when the decision was made. label is "#9", a short SHA, or a tag.
  evidence: { id: string; kind: string; label: string; title: string; state: string | null }[];
  decidedBy: string; decidedAt: string;
};
type Requirement = Omit<RequirementSummary, "review" | "evidenceCount"> & {
  description: string; createdBy: string; // createdAt and updatedAt come from RequirementSummary
  updatedBy: string; // who saved the current version; the creator until someone edits it
  acceptanceCriteria: { id: string; text: string; position: number }[];
  // Linked project documents, by title. archivedAt is the document's own archive time.
  documents: { id: string; title: string; fileName: string; contentType: string; archivedAt: string | null;
    linkedBy: string; linkedAt: string }[];
};
type Document = {
  id: string; projectId: string; title: string; fileName: string; contentType: string; sizeBytes: number;
  uploadedBy: string; uploadedByName: string; uploadedAt: string; archivedAt: string | null;
};
type ProjectMember = { userId: string; name: string; email: string; joinedAt: string; isOwner: boolean; role: "owner" | "admin" | "member" | "reviewer" | "observer"; commentEmails: boolean };
type AvailableRepository = {
  installationId: number; repositoryId: number; owner: string; name: string; fullName: string; isPrivate: boolean;
};
type ProjectRepository = AvailableRepository & { url: string; connectedBy: string; connectedAt: string };
type EvidenceCommit = { sha: string; message: string; author: string | null; date: string; url: string };
// One run of a check. Every run is listed (ADR-063): sorted by name, then kind, then oldest run first.
type EvidenceCheck = {
  name: string; result: "passed" | "failed" | "running" | "skipped" | "cancelled" | "neutral";
  url: string | null;          // only when the check has a page on github.com (its log)
  startedAt: string | null;    // a check run's start, or a pending status's time; null when GitHub gave none
  completedAt: string | null;  // null while running
  kind: "check" | "status";
  superseded: boolean;         // a later run of the same name and kind exists; only the newest counts for Evidence complete
};
// Checks stored before ADR-063 come back without startedAt or superseded changing meaning:
// startedAt is null and superseded is false, because only the latest run of each check was kept.
type Evidence = {
  id: string; requirementId: string; kind: "issue" | "pull_request" | "commit" | "release";
  number: number | null;                        // issues and pull requests
  state: "open" | "closed" | "merged" | null;   // issues and pull requests
  sha: string | null;                           // a commit, a pull request's latest commit, or a release's tagged commit
  tag: string | null; prerelease: boolean | null; // releases
  // Releases: evidence ID of each compared commit or merged pull request -> whether the release's history includes it.
  // A linked change with no entry was not compared (an unmerged pull request, or one from another repository).
  contains: Record<string, boolean> | null;
  title: string; author: string | null; url: string; repository: string;
  additions: number | null; deletions: number | null; changedFiles: number | null; // pull requests and commits
  commitCount: number | null; commits: EvidenceCommit[] | null;                    // pull requests (first 100 commits)
  // Pull requests (latest commit) and commits. checks is null when GitHub would not let them be read;
  // checkCount counts every run and may exceed the 100 stored. All three are null for issues.
  checks: EvidenceCheck[] | null; checkCount: number | null; checksReadAt: string | null;
  source: "manual" | "suggested"; // linkedBy is the person who added or confirmed the link
  githubCreatedAt: string; githubUpdatedAt: string; githubClosedAt: string | null;
  linkedBy: string; linkedAt: string; refreshedAt: string;
};
type EvidenceSearchItem = {
  number: number; kind: "issue" | "pull_request"; title: string; state: "open" | "closed" | "merged";
  author: string | null; url: string;
  linked: boolean; // linked to this requirement when the search ran
};
type UnlinkedItem = {
  number: number; kind: "issue" | "pull_request"; title: string; state: "open" | "closed" | "merged";
  author: string | null; url: string; updatedAt: string | null; // GitHub's updated time, UTC
};
type EvidenceEvent = {
  id: string; evidenceId: string; // for a rejection, the suggestion's ID
  action: "added" | "removed" | "confirmed" | "rejected" | "moved_in" | "moved_out";
  // The link as it was then: label is "#9", a release tag, or a short SHA.
  kind: Evidence["kind"]; label: string; title: string;
  actor: string; occurredAt: string;
  otherRequirementId: string | null; otherRequirementTitle: string | null; // the other side of a move
};
type EvidenceSuggestion = {
  id: string; number: number; title: string; state: "open" | "closed" | "merged"; author: string | null; url: string;
  reference: string; // what was found, such as "Closes #184"
  foundAt: string;
};
```

Review decisions (ADR-038): `note` may have up to 2,000 characters and is required
for `rejected` and `more_evidence`. `version` is the requirement version the
reviewer was shown; any other current version is refused with 409. The requirement's
author may record a decision (ADR-058 replaces ADR-038's author rule); an Observer gets
403 with "Observers can read decisions but not record them.", and an archived
requirement or project 409. Decisions are only
added: there is no update or delete. A decision is `outdated` when the requirement's
version, or the set of its evidence link IDs, differs from what was reviewed;
refreshing evidence does not change that.

`ownerUserId` on Project is retained historical creator provenance. Use `teamRole`
for management controls; project creation does not grant independent ownership.
`requirementCount` counts active requirements.

Timestamps are ISO 8601 UTC strings. Text is trimmed before saving.

## Errors

Errors are problem details (`application/problem+json`) with `title`, `status`, and `detail`.

| Status | Meaning | Suggested UI |
|---|---|---|
| 400 | Validation failed; `errors` maps fields such as `title`, `file`, or `acceptanceCriteria[2]` to messages | Show the messages next to the fields |
| 401 | Missing or invalid token | Send the user to sign in |
| 403 | Insufficient team role, a decision by the requirement's author, or the account record is missing | Show the `detail` |
| 404 | Not found, or not a member | Show a not-found state |
| 409 | Archived item, stale `version`, or onboarding required | Reload, or finish onboarding |
| 410 | Individual project membership writes retired | Manage membership through the team |

Limits: project names and requirement titles 1-200 characters, descriptions up to 10,000,
up to 50 acceptance criteria of 1-2,000 characters each, emails up to 254 characters,
document titles up to 200 characters, and file names up to 255. An upload body well over
4 MiB returns 413.

## Teams navigation and onboarding (ADR-039/040)

| Method | Path | Who | Body | Success |
|---|---|---|---|---|
| GET | `/teams` | any user | | 200 `Team[]`, only the caller's memberships, by name then ID |
| POST | `/teams` | existing account | `{ name, description? }` | 201 `Team`; caller is the sole owner and first member |
| GET | `/teams/{teamId}` | team member | | 200 `Team`; missing and inaccessible teams both return 404 |
| PATCH | `/teams/{teamId}` | Owner/Admin | `{ name, description? }` | 200 `Team` |
| GET | `/teams/{teamId}/members` | team member | | 200 `TeamMember[]`, Owner first, then name and user ID |
| PATCH | `/teams/{teamId}/members/{userId}` | Owner | `{ role: "admin" \| "member" \| "reviewer" \| "observer" }` | 200 `TeamMember` |
| DELETE | `/teams/{teamId}/members/{userId}` | permitted manager, or that user leaving | | 204 |
| POST | `/teams/{teamId}/ownership` | Owner | `{ userId }` existing other member | 200 `Team`; previous Owner is now Admin |
| PATCH | `/teams/{teamId}/preferences` | team member | `{ isFavorite?, isExpanded? }` | 200 `Team`; affects only the caller's membership |
| GET | `/onboarding` | existing account | | 200 `{ completed: boolean }` |
| POST | `/onboarding` | incomplete existing account | `{ name, description? }` | 201 `Team`; saves initial team and completion atomically |

```ts
type Team = {
  id: string; name: string; description: string; ownerUserId: string;
  createdAt: string; role: "owner" | "admin" | "member" | "reviewer" | "observer"; memberCount: number;
  isFavorite: boolean; isExpanded: boolean;
};
type TeamMember = {
  userId: string; name: string; email: string;
  role: "owner" | "admin" | "member" | "reviewer" | "observer"; joinedAt: string;
};
```

Creation saves the team, its owner's membership, and initial onboarding completion
when needed in one transaction. The request
cannot set ownership or a role. Names use the existing 1-200-character limit;
descriptions are optional, trimmed, and up to 10,000 characters. An absent description
is stored as an empty string. A token with no account row receives 403 on creation.
Validation uses the same 400 field-error format as projects. Timestamps retain the
PostgreSQL precision used by the other write endpoints.

`role` is relative to the caller. A single `ownerUserId` determines ownership;
non-owner membership roles are `admin`, `member`, `reviewer`, or `observer` (ADR-058). Only the Owner changes roles. Admins remove Members, Reviewers, and Observers; only the
Owner removes Admins. Any non-owner can leave voluntarily. Nobody removes the Owner
or changes their membership role (409); transfer ownership first. Transfer selects
any existing other member and makes the previous Owner an Admin. These mutations
lock the team row and recheck membership within a transaction, so concurrent
removal/promotion/transfer cannot orphan ownership or evade role restrictions.
There is no immediate-add endpoint; joining requires invitation acceptance. Team membership grants
access to all projects and requirements inside the team.

Next.js uses server-only `apiFetch` for all team reads and creation. The browser's
same-origin `GET /api/teams` checks the session and proxies the membership list for
the sidebar; `PATCH /api/teams/{id}/preferences` checks the session and forwards
only personal preference fields. Neither exposes a JWT. The create form uses an authenticated server
action. Team routes require a session and real membership, including planned sections.

Initial onboarding returns 409 if already completed or if a concurrent first-team
request won. Failed validation never completes it. The unique completion key prevents
two concurrent initial-team writes from both succeeding. GET completion persists even
when the caller no longer has a membership. The proxy redirects incomplete accounts
from protected pages to /onboarding, and POST /projects returns 409 with
`code: "onboarding_required"` for an incomplete existing account. Anonymous requests
remain 401, and an account without a user row remains 403. Project access follows the containing team as described above.

Change histories kept: criteria versions (ADR-051), acceptance decisions (ADR-038), follow-up
link changes (ADR-052), evidence link changes (ADR-054, ADR-056), comment changes (ADR-059),
requirement changes (ADR-065), and project settings changes (ADR-091). `GET
/projects/{projectId}/audit` merges these records (except criteria versions, which are read through
their own endpoints) into one trail, newest first. `GET /projects/{projectId}/settings/history`
lists the project settings changes without the audit trail's 200-entry cap. It records creation,
renames, archive and restore, and repository connects and disconnects. Project changes and events
are saved in the same transaction. Saving the same name, repeating archive or restore, or
disconnecting an empty connection creates no event. Every current team member can read either
history, including for archived projects. Both histories are read-only.


Team management uses authenticated server actions. Role changes require explicit
Save in a row; removal and leave require a named native confirmation dialog. Team
settings is one page with name/description, ownership transfer, and Leave team.
Member accounts see general settings as read-only. Transfer confirmation names the
team and recipient and explains the previous Owner becomes an Admin. Leaving opens
Teams and preserves onboarding completion. Menus/headers refresh after changes.
The team archive offers Owner/Admin Restore buttons with confirmation naming the
project and team. The server action validates project/team scope before calling
the existing restore endpoint, which rechecks current permissions. Members can
view the archive but have no restore controls. Restoration refreshes the archive
and active-project lists.

## Team invitations (ADR-040)

| Method | Path | Who | Body | Success |
|---|---|---|---|---|
| GET | `/teams/{teamId}/invitations` | Owner/Admin | | 200 `Invitation[]`, all statuses, newest first |
| POST | `/teams/{teamId}/invitations` | permitted manager | `{ email, role: "admin" \| "member" \| "reviewer" \| "observer" }` | 201 `{ invitation, token, teamName }` |
| POST | `/teams/{teamId}/invitations/{invitationId}/resend` | permitted manager | | 200 `{ invitation, token, teamName }`, fresh link |
| DELETE | `/teams/{teamId}/invitations/{invitationId}` | permitted manager | | 204, idempotent revocation |
| GET | `/invites/{token}` | public | | 200 `InvitationPreview`; invalid/replaced/unknown token 404 |
| POST | `/invites/{token}/accept` | verified matching account | | 200 `Team`, joins and completes onboarding atomically |

```ts
type InvitationStatus = "pending" | "accepted" | "revoked" | "expired" | "unavailable";
type Invitation = {
  id: string; teamId: string; email: string; role: "admin" | "member" | "reviewer" | "observer";
  inviterName: string; createdAt: string; issuedAt: string; expiresAt: string;
  status: InvitationStatus;
};
type InvitationPreview = {
  teamId: string; teamName: string; inviterName: string; email: string;
  role: "admin" | "member" | "reviewer" | "observer"; expiresAt: string; status: InvitationStatus;
};
```

Owners manage invitations for every role; Admins manage Member, Reviewer, and Observer
invitations, not Admin ones (ADR-058). Members, Reviewers, and Observers receive 403 on management; inaccessible teams and cross-team invitation IDs
return 404. Email is trimmed/lowercased and limited to 254 characters. Existing
members and duplicate unresolved invitations receive 409; resend an expired one.
Creating an invitation adds no membership. The secret is 32 random bytes, returned
as 64 hex characters only when issued; the database stores only its SHA-256 hash.
Links expire after seven days. Resend replaces the secret and issuer and renews
expiry, immediately invalidating the previous link. Accepted or revoked invitations
cannot be resent (409); create a new invitation when needed.

Acceptance requires both a verified account with the matching email and the
inviter's current permission. An Admin invitation requires its inviter to still be
the Owner. Lost permission yields `unavailable`; an authorized manager can resend.
Expired, revoked, and permission-invalid acceptance returns 410. Wrong/unverified
accounts return 403. All writes lock the same team row as membership/ownership
changes. Membership, token consumption, and completion commit together. Simultaneous
acceptances in different teams share an idempotent completion UPSERT. Repeated
acceptance by the same still-present member succeeds; a consumed link cannot rejoin
someone who left or was removed (409). Existing memberships retain their role.

The web offers an Invite people dialog from Members, email delivery through the
existing sender, and immediate Copy link. Email failure leaves the issued invitation
usable and offers copying/resending. The secret is not recoverable from the list;
resend issues a fresh link. Management uses a separate table and named revoke
confirmation. The acceptance screen is a focused full page. Exact 64-hex preview
URLs (and their legacy `/expired` redirect) are public; all other invitation paths
retain the deny-by-default gate. Sign-in/signup/verification preserve the invitation
destination. A preview alone never completes onboarding or unlocks project creation.
Preview responses disable caching, and the page sets `no-referrer`/no indexing.
API hosting request-start/finish logs are filtered below Warning because those
framework messages include raw token URLs. Production proxy logs must also avoid
recording invitation secrets. Project management writes share the team transaction
lock with role/removal/transfer changes and construct their response before commit,
so concurrent revocation cannot commit a write and then fail its membership read.

## Preferences (ADR-075, ADR-099)

| Method | Path | Who | Body | Success |
|---|---|---|---|---|
| GET | `/me/preferences` | any signed-in user | | 200 `Preferences`; the defaults until first saved |
| PUT | `/me/preferences` | existing account | `{ timeZone, startPage, startTeamId, showArchivedRequirements, theme? }` | 200 `Preferences` |
| PUT | `/me/preferences/accessibility` | existing account | `{ reduceMotion, textSize, underlineLinks }` | 204 |
| GET | `/time-zones` | any signed-in user | | 200 `string[]`: the IANA zones this server accepts, UTC first |

`Preferences` is `{ timeZone, startPage: "dashboard" | "projects" | "team", startTeamId: uuid | null,
showArchivedRequirements: boolean, theme: "light" | "dark" | "system",
reduceMotion: "system" | "always" | "never", textSize: "default" | "large" | "larger",
underlineLinks: boolean, updatedAt: string | null }`. Defaults are UTC, Dashboard, no team,
archived items hidden, Light, system motion, default text size, standard link styling, and a null
`updatedAt`. A caller only ever reads and writes their own. The Preferences PUT replaces the
submitted Preferences fields, keeps the current theme when omitted, and answers 400 with field errors for a zone that isn't an IANA name this server
knows (Windows names such as "Eastern Standard Time" are refused), a start page other than the
three, `startTeamId` missing for `team`, given otherwise, or not one of the caller's teams, and a
missing `showArchivedRequirements`; 403 when the token's user has no account record. The save is
one upsert, so concurrent first saves don't conflict. GET answers `dashboard` with a null team
when the stored team is one the caller has left. The accessibility PUT validates and replaces
only its three fields, leaving theme and other preferences intact.

## Notification settings (ADR-080)

| Method | Path | Who | Body | Success |
|---|---|---|---|---|
| GET | `/me/notification-settings` | any signed-in user | | 200 `NotificationSettings`; comment emails on until first saved |
| PUT | `/me/notification-settings` | existing account | `{ commentEmails }` | 200 `NotificationSettings` |

`NotificationSettings` is `{ commentEmails: boolean, updatedAt: string | null }`. A caller only
ever reads and writes their own. PUT answers 400 with a field error when `commentEmails` is
missing or null (a value of another type fails request binding, also 400) and 403 when the
token's user has no account record. The save is one upsert. `ProjectMember.commentEmails` says
whether each member wants comment emails, so the web server action that sends them (ADR-059)
skips those who don't.

## Personal data (ADR-100)

`GET /me/data` returns a private, uncached JSON object for the signed-in caller. The
document contains `profile`, `signInMethods`, `memberships`, `preferences` (including
comment emails), `comments`, and `decisions`. The API looks up every category by the
JWT subject. No user ID is accepted in the path or request body. The web download uses
`/api/me/data` and the filename `specthread-personal-data.json`.
