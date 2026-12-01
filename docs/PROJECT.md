SpecThread Project Definition

One-sentence description

SpecThread connects software requirements to inspectable implementation evidence such as GitHub issues, pull requests, commits, automated tests, and releases.

Problem

Project-management tools show that a task moved to “Done,” but that status alone does not show what code implemented the requirement, which checks ran, or whether the result reached a release. Evidence is scattered across tickets, GitHub, CI systems, and deployment history.

SpecThread gives each requirement a traceable evidence thread. A reviewer can follow the requirement to the work that claims to implement it and then decide whether the evidence is sufficient.

Intended users

Small software teams that manage requirements and development work.

Project managers or clients who need a readable view of implementation progress.

Developers and reviewers who need direct links to technical evidence.

Project ownership

A user may belong to multiple teams, and every project belongs to one team.
The combined projects view groups accessible projects by team, and each team
heading opens that team's projects view, which shows only that team's projects.
Every team member can read its projects, requirements, evidence, and decisions.
Owners, Admins, and Members work on requirements and links. A Reviewer, such as a
client signing off a milestone, also records review decisions but cannot edit
requirements or links. Nobody accepts a requirement they wrote (ADR-085). An Observer, such as an instructor, only reads (ADR-058), except
that every member, Observers included, can discuss a requirement in its comments without
changing its status or decision; the requirement's author and thread participants are
emailed about new comments and replies (ADR-059).
Only the team's Owner and Admins create projects or manage their names, settings,
and archive/restore actions (ADR-040).

After the first verified sign-in, required onboarding asks for the initial team's
name and optional description. The creator becomes its Owner. Completion is saved
on the server; leaving the browser or visiting another app page resumes incomplete
onboarding. Verified users arriving through an invitation can instead accept it,
join the invited team, and complete onboarding without naming a separate team.
Every new membership requires acceptance; Owners invite Admins, Members, Reviewers,
and Observers, and Admins invite every role except Admin. Invitations use email plus copyable links and expire after seven days.

Core workflow

A user creates a requirement with clear acceptance criteria.

The team associates the requirement with a GitHub repository and issue.

Pull requests and commits are linked manually or suggested from explicit references.

CI results, selected automated tests, and release information are collected.

SpecThread presents the evidence in one chronological thread.

An authorized reviewer accepts, rejects, or requests more evidence.

Story: create a requirement

As a tech lead (Danielle), I want to create a requirement with a title, description,
and testable acceptance criteria so that my team and the client agree on what "done"
means before work starts. Source: "Design the Box" F1. Acceptance criteria:

A requirement can't be saved without a title and at least one acceptance criterion.

Each acceptance criterion is stored and displayed as its own item.

The requirement records who created it and when.

Only members of the project's team can create requirements.

The requirement can also link the project documents it comes from or relies on (ADR-049).

Story criteria: editing and archiving requirements (ADR-050):

Edits save the editor's name and a timestamp.

Archived requirements are hidden from the default list but can still be opened read-only.

Archived requirements can't be edited or reviewed until restored.

Story: evidence status across a project

As an instructor (Angela), I want a summary of evidence status across a project's requirements so
that I can quickly see which ones are missing pull requests, checks, or releases. Source:
scenario "Checking student team progress before sprint review". Acceptance criteria (ADR-067):
the project page shows counts of requirements by evidence status; each count opens the list of
matching requirements; requirements that share the same linked pull request are flagged.

Story: a project's review state

As a tech lead (Danielle) or client reviewer (Robert), I want one page per project counting its
requirements by review decision and listing those waiting for one so that I know before a review
meeting what still needs sign-off. Source: scenario "Signing off a contract milestone".
Acceptance criteria (ADR-088, US-55): counts of Waiting, Accepted, More evidence requested, and
Rejected cover every active requirement once; waiting ones are listed Evidence complete first,
each saying why and opening its requirement; every member reads it.

Story: a project's pace

As an instructor (Angela), I want a project's insights to show how far its requirements are toward
sign-off, how long decisions take, and how many requirements were added each week so that I can
judge a student team's pace before sprint review. Source: scenario "Checking student team progress
before sprint review". Acceptance criteria (ADR-090, US-58): shares Evidence complete and Accepted;
median days to the current decision and median and longest waiting time, worded to claim no more
than the data shows; requirements created in each of the last 8 weeks in the viewer's time zone.

Story: a traceability matrix

As an instructor (Angela), I want one table with a row per requirement and a column for each part
of the evidence rule and the review decision so that I can see where every requirement stands
before sprint review. Source: scenario "Checking student team progress before sprint review".
Acceptance criteria (ADR-081, US-49): each evidence cell says Met, Missing, or Not available in
words; the matrix can be limited to one milestone; each requirement opens its page; every
member can read it.

Story: notice unlinked GitHub activity

As a tech lead (Danielle), I want to see the connected repository's recently updated issues and
pull requests that no requirement links so that work done outside the requirements is noticed
and traced. Source: the product goal of tracing requirements to implementation evidence.
Acceptance criteria (ADR-087, US-54): up to the 50 most recently updated, newest first, each with
its kind, state, author, and GitHub link; items linked only by archived requirements count as
unlinked; editors link an item to an active requirement from the list; a missing or unreadable
repository is explained.

Story: audit important changes

As a tech lead (Danielle), I want every important change (requirement edits, links, releases,
decisions) timestamped with who made it so that the record can be trusted later. Source: MVP
scope. Acceptance criteria (ADR-065): each of these changes stores the user and UTC timestamp;
audit entries can't be edited or deleted by users. Every member reads a requirement's changes on
its History page and the project's newest changes on its audit trail.

Story: see project settings history

As a team member, I want to see who created, renamed, archived, or restored my project and who
connected or disconnected its GitHub repository. Settings history lists every recorded change
newest first with the actor and time. Renames include both names. The same changes appear in
the project audit trail and are read-only (ADR-091, US-45).

Story: an inbox of other people's changes

As a tech lead (Danielle), I want one inbox listing the latest changes other people made across my
projects so that I see new decisions, links, edits, follow-ups, and comments without opening
each audit trail. Source: MVP audit scope. Acceptance criteria (ADR-084, ADR-091, US-50): newest
first, my own changes left out, filterable by kind, each opening its requirement or Settings
history, comment text never shown, at most 100 with a note when there are more.

Story: record a release or deployment

As a tech lead (Danielle), I want to record a release or deployment and see which requirements it
includes so that reviewers know the change actually reached staging or production. Source:
"Design the Box" F3. Acceptance criteria (ADR-066): a release records its name/tag, environment,
and date; requirements whose linked commits are in the release show it; the release record shows
who added it.

Story: run the predefined verification

As a tech lead (Danielle), I want to run the project's predefined Playwright verification and
record its result as evidence so that a browser-level check is available for a key workflow.
Source: MVP scope. Acceptance criteria (ADR-070): only the predefined verification path can be
run, and arbitrary tests are out of scope; the result, time, and run log are stored as evidence on
the linked requirement. The verification runs in the project's own GitHub Actions, not on
SpecThread's servers.
Every member also reads the project's newest runs across all requirements, counted by outcome,
and each run's own page (ADR-089, US-56).

Story: milestone progress toward sign-off

As a client reviewer (Robert), I want each milestone or sprint listed with how many of its
requirements are Evidence complete and Accepted so that I know which milestone is ready for me
to sign off. Source: scenario "Signing off a contract milestone". Acceptance criteria (ADR-082,
US-51): each milestone shows its counts and one status (Accepted only when every requirement is
Accepted; otherwise Ready for sign-off when every one is Evidence complete; otherwise In
progress); each opens its filtered requirement list, matrix, and PDF export.

Story: export requirements as a PDF

As a client reviewer (Robert), I want to export a set of requirements with their decisions and
evidence summary as a PDF so that I can send it to someone who won't log in, such as my CFO.
Source: scenario "Signing off a contract milestone". Acceptance criteria (ADR-068): the export
includes each requirement's title, acceptance criteria, evidence status, and latest decision with
reviewer and date; it can be limited to one milestone or sprint; links in the PDF point back to
SpecThread.

Story: see who worked on a requirement

As an instructor (Angela), I want to see the authors of the commits and pull requests linked to
each requirement so that I can ask informed questions about who worked on it. Source: scenario
"Checking student team progress before sprint review". Acceptance criteria: each requirement
lists the distinct authors of its linked commits and pull requests (including the commits inside
linked pull requests), alphabetically; no contribution score, count, or ranking is shown.

Story: connect a GitHub repository

As a tech lead (Danielle), I want to connect one GitHub repository to a project so that
SpecThread can read its issues, pull requests, commits, and check results. Source: "Design
the Box" F2. Acceptance criteria (ADR-032, ADR-041):

Connection uses the SpecThread GitHub App.

Only the team Owner or an Admin can connect or disconnect the repository.

A project connects to at most one repository; the connected repository's name is shown on the project.

Story: link issues and pull requests

As a tech lead (Danielle), I want to link GitHub issues and pull requests to a requirement
so that the work that implements it is visible in one place. Source: "Design the Box" F2.
Acceptance criteria (ADR-033, ADR-054):

Users can find an issue or pull request by number or title.

Each link shows the item's title, state (open/closed/merged), and author.

Each link records who created it and when.

A link can be removed, and the removal is recorded.

Story: evidence updates from GitHub on its own

As a tech lead (Danielle), I want SpecThread to update linked issues, pull requests, checks, and
verification runs as soon as GitHub reports a change so that the evidence is current without
anyone pressing Refresh. Source: product owner decision (automation). Acceptance criteria
(ADR-086, US-53): only deliveries signed with the configured secret are accepted; they refresh
the requirements that link what changed, as the manual refresh does; the manual refresh still
works when a delivery is lost.

Story: suggest links from explicit references

As a tech lead (Danielle), I want SpecThread to suggest links from explicit references such
as "Closes #184" so that I don't have to link every pull request by hand. Source: "Design
the Box" F2 / MVP scope. Acceptance criteria (ADR-056):

Suggestions are clearly labeled "Suggested" and are not counted as evidence until confirmed.

A user can confirm or reject each suggestion.

Once the GitHub webhook is set up (ADR-086), a pull request that says it closes a linked issue is
suggested as soon as GitHub reports it, without pressing "Find suggestions"; it is still only a
suggestion until someone confirms it, and a rejected one isn't suggested again (US-57).

Confirming or rejecting is recorded with name and timestamp.

Story: see what waits for my decision

As a client reviewer (Robert), I want one page listing the requirements waiting for my decision
across every project I can review so that I don't have to open each project to find what needs
signing off. Source: scenario "Signing off a contract milestone". Acceptance criteria (ADR-083,
US-48): the Reviews page lists active requirements with no decision yet, or changed since their
latest decision, in active projects where my role records decisions; Evidence complete ones come
first, then the longest-waiting; each opens the requirement; a project that can't be read is
named and the rest still show.

Story: one chronological evidence thread

As a client reviewer (Robert), I want one chronological thread for each requirement showing its
criteria, links, checks, releases, and decisions so that I don't have to search several systems.
Source: MVP scope. Acceptance criteria (ADR-064, with US-20's "new evidence added after a
decision appears after it"):

The thread lists events in time order, newest last.

Each event shows what happened, who did it, and when.

The acceptance criteria are shown at the top of the thread.

Story: the thread shows every recorded event

As a client reviewer (Robert), I want the evidence thread to include every change SpecThread
records about a requirement so that I can follow its whole history in one place. Source: MVP
success criteria. Acceptance criteria (ADR-078, US-47): the thread also lists requirement changes,
releases recorded for the project that include it (or did, through a change since unlinked), verification runs and their results,
follow-up links added and removed, and comments posted, edited, and deleted without their text,
each with who and when and a link where the source has a page; a source that can't be read is
named and the rest still shows.

Story: move a wrongly linked pull request

As a tech lead (Danielle), I want to move a wrongly linked pull request to the correct
requirement so that a developer's mistaken issue reference doesn't misstate the evidence.
Source: scenario "Changing a requirement after its code was merged". Acceptance criteria (ADR-056):

A user can unlink a pull request from one requirement and link it to another.

Both requirements' timelines show the change, who made it, and when.

MVP scope

The first usable version should support:

multiple team memberships and projects owned by teams;

creating, viewing, editing, and archiving requirements;

writing testable acceptance criteria;

uploading project reference documents (PDF, DOC, DOCX) that every member of the project's team can download (ADR-047), and linking them from requirements (ADR-049);

connecting one GitHub repository;

linking GitHub issues and pull requests to a requirement;

displaying relevant commits, pull-request status, and CI/check results;

recording a release or deployment reference;

presenting an evidence timeline for each requirement;

recording a human review decision and note;

one small, predefined Playwright verification path as a proof of concept;

audit timestamps for important state changes.

Explicitly out of scope for the MVP

Automatically understanding or proving every arbitrary feature.

Replacing Jira, Linear, GitHub Issues, or a full test-management suite.

Supporting multiple source-control providers.

Generating production code from requirements.

Autonomous merging, deployment, or requirement approval.

A general-purpose browser-testing platform.

Complex enterprise permissions, billing, or multi-tenant administration.

Microservices, event streaming, or infrastructure added only for hypothetical scale.

Evidence and verification language

Use precise product language:

“Linked” means an artifact has an explicit or user-confirmed relationship to a requirement.

“Check passed” means a recorded automated check reported success.

“Evidence complete” means the configured evidence policy is satisfied. Until a configurable policy exists, the team's fixed rule applies (ADR-057, story US-14): an issue is linked; a merged pull request is linked; the checks on the final commit of every merged pull request could be read, at least one passed, and none failed, is still running, or was cancelled (passed, skipped, and neutral are acceptable; only each check's newest run counts, and earlier runs a re-run replaced are shown as history, ADR-063); and every merged pull request is included in a linked release or in a release recorded for the project on its Releases tab (ADR-069). A requirement that is missing any part shows which part. Linked commits and unmerged pull requests neither count toward nor block it. Evidence complete is shown separately from Accepted.

“Accepted” means an authorized human other than the requirement's author approved it (ADR-085).

The plain-language explanations a reviewer can open on a requirement (story US-17) live in
app/web/src/lib/glossary.ts: issue, pull request, merged, commit, check, release, and the four
labels above. Change them there so every page says the same thing.

Do not label a requirement “proven correct.” Passing checks are evidence, not proof of all possible behavior.

Success criteria

The MVP succeeds if a reviewer can open a requirement and answer these questions without searching multiple systems:

What was requested?

What acceptance criteria were defined?

Which issue, pull request, and commits implemented it?

Which automated checks ran, and what were their results?

Was the change associated with a release or deployment?

Who accepted or rejected the available evidence, and when?

Later possibilities

After the deterministic workflow works, the team may explore AI-assisted summaries, candidate link suggestions, risk flags, and acceptance-criterion drafting. Every suggestion must be labeled, reviewable, and reversible.
