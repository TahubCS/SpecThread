Architecture Decision Log

Record durable choices here. Add a new entry; do not rewrite history merely because a later decision supersedes an earlier one.

From ADR-076 on, each new decision is its own file, `docs/decisions/ADR-NNN-<short-title>.md`,
written in the same form (title line `ADR-NNN: ...`, then Status, Context, Decision,
Consequences). This file keeps ADR-001 to ADR-075 and takes no new entries, so parallel branches
don't edit the same lines. Take the next number after the highest one here, in docs/decisions/,
and in open pull requests; tests/api/docs.spec.ts fails when two ADRs share a number.

ADR-001: Use Next.js for the web application

Status: Accepted

Context: The earlier proposal used SvelteKit, but the initialized project and team direction use Next.js.

Decision: Use Next.js App Router with TypeScript for the web application.

Consequences: The team needs one agreed Next.js structure and must avoid duplicating API domain logic inside Next.js when ASP.NET Core owns the backend.

ADR-002: Use ASP.NET Core as the product API

Status: Accepted

Context: The project is intended to expose the team to a stack beyond a single full-stack JavaScript application.

Decision: Use an ASP.NET Core Web API for domain rules, authorization, persistence coordination, and external integrations.

Consequences: The web and API need an explicit contract. Running two applications adds setup cost, so boundaries must remain simple.

ADR-003: Start as a modular monolith

Status: Accepted

Context: SpecThread has several conceptual domains but no demonstrated need for independently deployed services.

Decision: Keep one API deployment with internal modules and one web deployment.

Consequences: Development and transactions remain simpler. Modules can be extracted later only if evidence justifies it.

ADR-004: Treat automated results as evidence, not proof

Status: Accepted

Context: Arbitrary requirements cannot be conclusively verified by AI or one browser test.

Decision: SpecThread aggregates evidence and evaluates configured checks, while an authorized human makes the final acceptance decision.

Consequences: UI language, statuses, and data models must distinguish linked evidence, passing checks, evidence completeness, and human acceptance.

ADR-005: Standardize automated behavior testing on Playwright Test

Status: Accepted

Context: The team requested Playwright configuration first and a shared testing approach for the project.

Decision: Use @playwright/test as the runner for all automated behavior tests. Keep a single root playwright.config.ts with tests under tests/. Start with Chromium and a smoke test for the existing homepage. Playwright builds and starts its own production web server on 127.0.0.1:3100 and does not reuse another process. Retain traces and screenshots on failure, and generate an HTML report. Use request fixtures for future HTTP API tests and browser-free tests for directly testable TypeScript logic.

Consequences: The only new direct dependency is a development dependency, @playwright/test. Developers must install its Chromium binary. Test runs require a production build; the existing next/font/google setup also requires access to Google Fonts during that build. Linting, type checking, and builds remain separate quality checks. Playwright cannot directly execute C# unit tests; API behavior will be tested over HTTP, and adding another runner requires a later recorded team decision. This decision does not choose API contracts, move the web app, or broaden the product's runtime-verification scope.

ADR-006: Separate applications in app/web and app/api

Status: Accepted

Context: The user explicitly approved retaining ASP.NET Core, moving Next.js into app/web, and targeting .NET 10 while working on main.

Decision: Preserve the existing Next.js app in app/web; add a minimal ASP.NET Core 10 API in app/api. Use npm workspaces with one root package-lock.json and root Playwright tooling. Use Node.js 24/npm 11 and pin the .NET SDK to 10.0.401 with patch roll-forward. The health-only API requires no database. Development OpenAPI is the inspectable API contract.

Consequences: Each application has its own runtime and build, with root convenience commands. Supersedes the initial root-web layout described in ADR-005. The user controls branch creation under the existing permission policy.

ADR-007: Supabase PostgreSQL with EF Core as the sole ORM and migration owner

Status: Accepted

Context: The user selected Supabase PostgreSQL and subsequently approved replacing the proposed TypeScript-only Drizzle ORM with EF Core for the C# backend.

Decision: Use EF Core 10 with Npgsql for data access and schema migrations. Initialize and verify the context before database execution. Use one local dotnet-ef tool manifest. Keep credentials in API user-secrets or environment variables. Do not automatically create databases or apply migrations during startup. Do not introduce Drizzle or a competing migration system.

Consequences: No application schema is invented in the foundation. The future persistence task must define authorization, schema exposure/RLS, and migration rollback before creating tables. Supabase-owned auth/storage schemas remain outside EF ownership. The initial health endpoint does not imply database readiness. The project-scoped Supabase MCP connection is developer tooling, not application database authentication. Optional duplicate Supabase skills are unnecessary because the Supabase skill is already installed.

ADR-008: Stage the UI before authentication and persistence

Status: Accepted

Context: The user approved Better Auth with GitHub OAuth, GitHub Apps for repository access, and owner/member project access, then explicitly limited the immediate task to a minimal UI skeleton on main.

Decision: Add home, login, signup, and a public dashboard preview first. No simulated sessions, credential collection, product tables, or deployment in this stage. Later implement Better Auth in Next.js with authentication-only database access and C# token validation; keep product data access in the API. Enforce project membership, allow members to create/edit requirements, and restrict project ownership changes to authorized owners. Review/approval permissions still require agreement before review endpoints exist.

Consequences: The planned authentication-only database access is an explicit exception to the earlier API-only database boundary. EF remains the migration owner, with Better Auth schema compatibility to be verified before implementation. Tables await the user's next instruction, followed by auth and GitHub work. Vercel is the chosen web host; deployment and the final API hosting plan remain deferred. Public dashboard access is only for this empty preview and must be replaced with enforced access before exposing product data.

ADR-009: Initial Application and Authentication Schema with EF Core and RLS

Status: Accepted

Context: Persistence foundation requires establishing the initial database schema supporting both Better Auth (core + JWT plugin) and SpecThread core domain models (projects, project members, requirements, and acceptance criteria). Tables hosted on Supabase must not be exposed unintentionally through public PostgREST / Supabase Data APIs.

Decision: Use EF Core 10 to manage the initial schema migration (20260919042809_InitialSchema). Map Better Auth tables (user, session, account, verification, jwks) with camelCase column naming matching Better Auth 1.7.5 expectations. Map SpecThread domain tables (projects, project_members, requirements, acceptance_criteria) with snake_case naming, check constraints, foreign keys, and optimistic concurrency versioning on requirements. Embed Row Level Security (RLS) enablement and permission revocation (REVOKE ALL FROM PUBLIC, anon, authenticated) directly into the migration transaction so that tables are securely isolated by default. Generate and preserve idempotent forward (docs/schema/initial.sql) and backward (docs/schema/rollback.sql) scripts, and verify them against disposable test containers.

Consequences: The database schema is strictly locked down from browser and anon/authenticated Supabase roles by default. Better Auth in Next.js and EF Core in ASP.NET Core access PostgreSQL via authenticated connection pooling. Database rollback is defined and automated in Playwright tests.

ADR-010: Web Deployment on Vercel and API Container Deployment on Render

Status: Accepted

Context: The SpecThread product architecture requires hosting platforms for both deployable units: the Next.js web application (in app/web) and the ASP.NET Core 10 Web API (in app/api).

Decision: Deploy the Next.js web application to Vercel with Root Directory set to app/web and workspace build support. Deploy the ASP.NET Core 10 Web API to Render as a Docker web service using a multi-stage Dockerfile based on official Microsoft .NET 10 SDK and ASP.NET runtime images. Supply a render.yaml blueprint configuring service parameters, the /health endpoint for liveness checks, and unprivileged execution (USER $APP_UID) on port 8080. Secrets and database connection strings are passed exclusively through platform environment variables and never committed.

Consequences: Clear separation of operational concerns. The Next.js frontend benefits from Vercel's global edge network and serverless rendering, while the C# API runs in a reproducible Linux container on Render with zero cloud vendor lock-in.

ADR-011: Supabase Root CA Baking in Docker Container for Linux Trust Store Integration

Status: Accepted

Context: Connecting Npgsql with `SSL Mode=VerifyFull` to Supabase's connection pooler requires trusting the custom `Supabase Root 2021 CA`. In local Windows development, this previously required an absolute file path in `Root Certificate=...`. On Render, absolute container paths in environment variables are fragile and leak deployment details into connection strings.

Decision: Place the public Supabase Root 2021 CA certificate in `app/api/certs/prod-ca-2021.crt`. During the Docker runtime stage, copy this certificate to `/usr/local/share/ca-certificates/supabase-root-2021.crt` and execute `/usr/sbin/update-ca-certificates`. This registers the certificate directly into Debian's system certificate bundle (`/etc/ssl/certs/ca-certificates.crt`).

Consequences: In production on Render, the Npgsql connection string simply requires `SSL Mode=VerifyFull;` without specifying `Root Certificate=...` or any file path. Both Linux OpenSSL and .NET `X509Chain` natively validate the Supabase TLS certificate chain. Local development can either continue using the existing local certificate path or rely on developer root stores.

ADR-012: Require explicit auth configuration and verified database TLS

Status: Accepted

Context: The user approved fixing hardcoded auth fallbacks, disabled certificate
verification, and broad trusted-origin wildcards on main.

Decision: Require an explicit random secret, PostgreSQL URL, and canonical app
origin. Trust only that origin. Enable the dashboard plugin only with an explicit
environment key. Verify TLS for remote PostgreSQL; optionally supply the CA PEM
through DATABASE_CA_CERT. Keep loopback plaintext for local testing. Isolate
Playwright auth settings from developer credentials. EF remains the migration owner.

Consequences: Deployment settings must be updated before releasing these fixes.
Previously committed dashboard credentials need rotation outside the repository.
JWT validation, project authorization, and GitHub Apps are separate unfinished work.
Correction to ADR-009: the generated forward/rollback scripts are not idempotent;
RLS is enabled with no allow policies, rather than user-specific access policies.

ADR-013: Prefer Vercel client IP headers for Better Auth

Status: Accepted

Context: The user approved implementing only recommendation 1 (proxy IP headers)
on main. Better Auth runs in Next.js on Vercel.

Decision: Resolve client IPs from x-vercel-forwarded-for first, then
x-forwarded-for. Keep Better Auth's IP parsing and rate-limit defaults; do not
trust unrelated proxy headers or add speculative trusted proxy ranges.

Consequences: The deployment must use trusted Vercel ingress and must reassess
header trust if its proxy topology changes. In-memory limits remain per instance;
shared storage, OAuth error pages, database joins, and app naming are deferred.

New decision template

ADR-014: Complete auth error handling, joins, and shared rate limits

Status: Accepted

Context: After recommendation 1, the user approved all nine implementation and
verification steps on main, including shared storage and the remaining insights.

Decision: Name the auth application SpecThread, use the existing PostgreSQL
adapter's joins, and use database-backed rate limiting through an EF-owned
AuthRateLimits migration. Keep production-only default enforcement and existing
thresholds. Provide a public /auth/error page with fixed messages, use both
global and per-flow error destinations, handle returned initiation errors, and
use same-origin browser auth requests. Retain exact trusted origins and TLS.

Consequences: Apply the migration before deploying the web app; database outages
affect rate-limited requests. No new production dependency or service is added.
Tests now require Docker even for the managed web server to exercise production
database rate limiting with isolated credentials. Real OAuth and proxy behavior
still require deployment verification. Rollback order is documented in DATABASE.md.


ADR-015: Validate Better Auth ES256 JWTs in the API through JWKS

Status: Accepted

Context: The API must identify callers before any product endpoint or project
membership check can exist. Better Auth's JWT plugin defaults to EdDSA (Ed25519),
which ASP.NET Core's JwtBearer and IdentityModel cannot validate without an
additional cryptography dependency. Better Auth publishes a bare JWKS without an
OpenID discovery document.

Decision: Configure the Better Auth JWT plugin with ES256. The API uses
Microsoft.AspNetCore.Authentication.JwtBearer and fetches public keys over HTTP from
{Auth:Issuer}/api/auth/jwks through IdentityModel's cached ConfigurationManager.
Auth:Issuer (environment Auth__Issuer) is the web app's exact origin: HTTPS, or HTTP
on loopback. Tokens must be ES256, signed by a published key, unexpired (30-second
skew), and have iss and aud equal to that origin. The sub claim is the Better Auth
user id. All endpoints require an authenticated user with a subject unless marked
AllowAnonymous; /health and development OpenAPI are anonymous. Unknown routes
return 401 to anonymous callers and 404 to authenticated callers. GET /me returns
{ "userId": sub } as the smallest verifiable authenticated endpoint.

Consequences: One new direct API package, from the ASP.NET Core release train.
The API depends on the web app's JWKS endpoint for key refreshes, not the jwks
table format. A missing or invalid Auth:Issuer keeps the API and /health running
but fails requests that present a token with an explicit configuration error.
Existing EdDSA keys must be expired once after deploying the web change, or
Better Auth keeps signing with them (DEPLOYMENT.md). Project membership, role
rules, and callers sending tokens from the web app remain separate work.

ADR-016: Email/password and Google sign-in with account linking

Status: Accepted

Context: The team decided SpecThread accounts should not depend on GitHub alone.
Users need traditional sign-in and Google sign-in, and must be able to connect
GitHub to an existing account. (ADR-015 is used by the separate API JWT
validation change.)

Decision: Enable Better Auth 1.7.5 email/password sign-in with required email
verification before sign-in, a 12-character minimum password, verification links
that sign the user in, single-use reset links, and session revocation on reset.
Keep GitHub sign-in and add Google; each social provider is enabled only when both
its client ID and secret are set. Signed-in users link or unlink Google and GitHub
from /account. Unlinking must leave at least one usable method: email/password or
a provider enabled in this deployment. The account page and a server-side
account delete hook, scoped to /unlink-account, both enforce this; Better Auth
alone only refuses to remove the last linked account. Unlinking requires a
recent sign-in. Implicit linking by matching email keeps Better Auth's
default: the provider must verify the email and the local email must be verified;
no provider is trusted to bypass this. Explicit linking allows a provider email
that differs from the account email (allowDifferentEmails), because the user is
already signed in and completes the provider's OAuth. Duplicate sign-ups and reset
requests answer identically, so they do not reveal which emails have accounts.

Email is sent through Resend's HTTP API with fetch; no new package. RESEND_API_KEY
and EMAIL_FROM are required unless EMAIL_DELIVERY=log, which prints messages
(including one-time links) to the server console and is accepted only for a
loopback BETTER_AUTH_URL, for local development and tests.

Consequences: No database migration; the existing account, user, and verification
tables already hold credentials, verification state, and links. Deployments need
Resend and Google configuration before shipping (DEPLOYMENT.md). Email delivery
failures block sign-up verification and resets until fixed. The team GitHub App is
private, so non-owners cannot use it for sign-in or linking until it is made public
or replaced with an OAuth App. Two-factor authentication, email changes, and
account deletion remain out of scope.

ADR-017: Validate auth inputs early and encrypt newly stored OAuth tokens

Status: Accepted

Context: The user requested a skill-guided auth configuration improvement on
auth/optimize after the earlier configuration work was merged.

Decision: Parse configured CA PEM certificates before constructing the pool;
trim GitHub credentials and require a complete pair when enabled; use Better
Auth 1.7.5's built-in account.encryptOAuthTokens for OAuth writes. Keep the
existing EF schema, secret, exact origins, joins, and shared rate-limit storage.

Consequences: No new dependency, environment variable, or migration. Bad local
configuration now fails early without exposing values. Encryption does not
backfill historical plaintext tokens. Deployment must retain the encryption
secret and option; see DEPLOYMENT.md for compatibility and rollback limitations.

ADR-018: Group informational routes and show personal and team projects together

Status: Accepted

Context: The frontend scaffold exposed separate Dashboard, Teams, and Projects
areas. The user clarified that a person can have personal projects as well as
projects owned by a team, questioned a standalone Search page, and chose an
About hub for the informational pages.

Decision: Keep `/dashboard` as the overview, `/teams` for team navigation, and
`/projects` for every project the user can access, including personal and
team-owned projects. Keep `/teams/[teamId]/projects` as the team-specific subset.
Remove the standalone `/search` route; search can be added within lists when
needed. Use `/about` as a hub with `/about/how-it-works`, `/about/privacy`, and
`/about/terms` as directly linkable pages.

Consequences: The frontend routes remain placeholders until product data and
authorization are implemented. Team membership, personal-to-team transfers,
review permissions, and the supporting schema/API contract need separate work.
No new database field or backend behavior is implied by the scaffold alone.

ADR-019: Navigate the route scaffold and redirect existing sessions

Status: Accepted

Context: The frontend scaffold had valid URLs but few links between pages. The
user requested navigation through all reserved pages without a visual redesign,
and a dashboard redirect when an existing user visits login or signup.

Decision: Keep one catalog of reserved frontend routes for parent, child, and
related placeholder links. Use clearly labeled example IDs where no project
data exists. Keep the dashboard public while it is an empty preview. On login
and signup, validate the Better Auth session on the server and redirect an
already authenticated user to `/dashboard`; successful GitHub OAuth already
uses `/dashboard` as its callback URL. Show login and signup links in the main
navigation only when there is no active client session.

Consequences: Placeholder links demonstrate the intended journey but do not
assert that example entities exist. The Better Auth session, rather than a raw
browser token or cookie presence, determines the server redirect. Product data
and authorization still require separate implementation before protected pages
are exposed.

ADR-020: Share a product shell and show a labeled dashboard preview

Status: Accepted

Context: The user selected a compact dashboard design with a persistent sidebar,
grouped requirement rows, and an inline evidence path. Product data and membership
authorization are not yet available, while the route scaffold remains public.

Decision: Use one persistent client shell in the Next.js root layout for product
routes, retaining the existing public header for public pages. The dashboard shows
illustrative requirement and evidence rows with a visible preview label. Its links
to entity pages use clearly labeled example routes. Keep login and signup session
redirects unchanged. Use a single line-icon package for interface icons and a
small generated image asset for the thread-inspired brand mark.

Consequences: Route transitions retain the sidebar and only the central page
content changes. The preview does not represent account data or claim that
repository evidence has been collected. Replace sample rows and example team links
when authorized project APIs are available, and protect product routes before
showing private data. This supersedes the empty-preview state in ADR-019.

ADR-021: Separate workspace and settings sidebars joined by a profile menu

Status: Accepted

Context: The user adopted Linear as a design reference. Settings shared the product
sidebar, and informational, onboarding, and account pages still used the public top
navbar. The user asked for work-related pages and everything else to use separate
sidebars, with a profile menu linking them and no navbar outside landing and sign-in.

Decision: Choose the frame from the pathname. `/`, `/login`, `/signup`,
`/forgot-password`, `/reset-password`, and `/auth/error` keep the public header.
`/settings`, `/account`, `/help`, `/about`, `/welcome`, `/onboarding`, and `/invites`
use a settings sidebar grouped as Personal, Security & data, Getting started, and
Help & about. Its top link returns signed-in users to the workspace and signed-out
visitors to the landing page. All other routes, including unknown routes, use the workspace sidebar.
A profile menu at the top of the workspace sidebar offers Settings, Account, and Log
out, or Settings, Log in, and Sign up when signed out. The account page moves to
`/settings/account`; `/account` redirects there. This supersedes ADR-020's statement
that public pages retain the existing header.

Consequences: New routes use the workspace sidebar unless deliberately listed as
public or settings routes. Linear is a reference, not a specification, so visual
details can change without a new decision. Workspace switching and member
management remain unimplemented.

ADR-022: Landing sections replace the About pages; policy pages stay public

Status: Accepted

Context: With ADR-021, the About and How it works links on the landing page opened
pages inside the settings sidebar, so visitors who had not signed in were taken into
the application shell. The user treated this as a security concern and supplied a new
landing page design with animated product previews.

Decision: The landing page uses the supplied design, rendering its own header and
footer, and adds About and How it works as sections below the hero. `/about` and
`/about/how-it-works` redirect to `/#about` and `/#how`. Privacy and Terms move to
public pages at `/privacy` and `/terms` that show only the minimal public header;
`/about/privacy` and `/about/terms` redirect there. The settings sidebar no longer
lists About, How it works, Privacy, or Terms, and Help moves into its Getting started
group. Landing animations pause on request and show their finished state when the
visitor prefers reduced motion. On narrow screens the page stacks and the wide
product previews scroll inside their own containers. This supersedes ADR-018's About
hub and the About entries in ADR-021.

Consequences: Visitors can explore everything public without entering the app
shell. Application routes such as `/dashboard` and `/settings` remain reachable by
URL until route protection is implemented; this decision does not add access
control. Policy text is still a placeholder.

ADR-023: Deny-by-default page access through a Next.js proxy

Status: Accepted

Context: Every application page, including the dashboard preview, settings, and
invitations, rendered for visitors without a session. The user treated this as a
security issue and chose to require sign-in everywhere except the landing, sign-in,
and policy pages.

Decision: `app/web/src/proxy.ts` validates the Better Auth session with
`auth.api.getSession` for every page request except `/`, `/login`, `/signup`,
`/forgot-password`, `/reset-password`, `/auth/error`, `/privacy`, and `/terms`, which
`isPublicPath` in `lib/app-navigation.ts` lists once. The matcher skips `/api/*`,
Next.js internals, and the public image files. Without a valid session the visitor is
redirected to `/login?next=<requested path and query>`; `safeNextPath` accepts only
same-site paths other than login and signup, defaulting to `/dashboard`, and every
sign-in method returns there. Session lookup errors propagate so a failed lookup never
renders a page. Pages that load data keep their own session checks. This supersedes
the public dashboard preview in ADR-019 and ADR-020, and ADR-021's signed-out "Back to
home" link in the settings sidebar, which only signed-in users now reach.

Consequences: New pages are protected unless deliberately added to the public list.
Each protected page request performs one session lookup. API authorization (project
and team membership) remains separate work in the C# API.

ADR-024: Projects and requirements API with member authorization

Status: Accepted

Context: Frontend developers need to read and change product data. The API exposed
only /health and /me, although EF Core already mapped projects, project_members,
requirements, and acceptance_criteria. The user chose the scope (projects,
requirements, acceptance criteria) and the authorization model below.

Decision: The API exposes /projects (list, create, get, rename, archive),
/projects/{id}/requirements (list, create), and /requirements/{id} (get, replace,
archive); docs/API.md is the contract summary and the Development OpenAPI document
is authoritative. Creating a project adds the creator as owner and member in one
transaction. Any member reads and edits the project's requirements; only the owner
renames or archives the project. Non-members receive 404, not 403, so the API does not
reveal that a project exists. A token whose subject has no user row cannot create
projects (403). Writes to archived projects or requirements return 409; archiving is
idempotent and keeps the first timestamp. Requirement updates send the whole
acceptance-criteria list and the loaded version; criteria are replaced in one
transaction with positions taken from list order, the version increments, and a stale
version returns 409. Text is trimmed. Limits: project names and requirement titles
1-200 characters, descriptions up to 10,000, up to 50 criteria of 1-2,000 characters.
Failures return RFC 9457 problem details; validation errors list fields. Next.js server
code calls the API through `apiFetch` in app/web/src/lib/api.ts, which exchanges the
session for a Better Auth JWT and reads the API origin from server-only
SPECTHREAD_API_URL; browsers do not call the API directly, so no CORS is configured.

Consequences: No schema change or migration was needed. Member management is
covered by ADR-025. Invitations, ownership transfer, teams, unarchiving, and audit
events are not yet implemented. Each
API call from Next.js performs a token exchange. Criteria IDs change on every update,
so later evidence links must not reference criterion IDs without revisiting this
(ADR-051 later keeps each saved criteria list as a numbered version, still not by ID).

ADR-025: Owners add existing accounts to projects by email

Status: Accepted

Context: ADR-024 enforced project membership, but members could only be added in
the database. The user chose immediate adds of existing accounts instead of
invitations. Only the owner manages members, any member may leave, and the owner
cannot be removed.

Decision: GET /projects/{id}/members lists members to any member. It returns name,
email, join time, and isOwner, with the owner first. POST /projects/{id}/members
takes `{ email }` (owner only). The address is trimmed, at most 254 characters, and
matched without regard to case. It must belong to an account with a verified
address, so registering someone else's address without verifying it grants
nothing. An unknown or unverified address returns 400 on `email`. A duplicate
returns 409, including when concurrent adds hit the primary key.
DELETE /projects/{id}/members/{userId} returns 204. It is allowed for the owner, or
for a member removing themselves. Anyone else gets 403. Removing the owner returns
409, and so does a change to an archived project. Non-members get 404, as in ADR-024.

Consequences: Owners can tell whether an email has a verified SpecThread account.
This trade-off is accepted because only an authenticated project owner can ask.
Members see each other's email addresses. Requirements created by a removed member
keep their created_by. Invitations for people without accounts (the /invites
scaffold), ownership transfer, and rate limiting of member lookups remain future
work. No schema change was needed.

ADR-026: Product pages read through server components and write through server actions

Status: Accepted

Context: The projects list and create-project pages are the first pages that use the
API. ADR-024 requires that browsers never call the API directly. ADR-018 described
/projects as covering personal and team-owned projects, but the API has no teams.

Decision: A page loads its data in an async server component with `apiFetch` and
validates the response shape before rendering (app/web/src/lib/projects.ts). A failed
load throws, so the shared error page offers a retry; a route `loading.tsx` covers the
wait. Forms post to a server action and use React's `useActionState`. The action
validates input with the same limits as the API, shows the API's 400 field message
next to the field, and shows one general message for any other failure, which is
logged on the server. No form or validation library is added. Creating a project
makes a personal project owned by the caller; the form has no team choice until the
API supports teams.

Consequences: Product pages render on every request and need the API to be reachable.
Session expiry during a form submit shows the general failure message, not a sign-in
prompt. Browser tests need a real API, so the test web server starts one (docs/TESTING.md).

ADR-027: Black-and-white visual system for the signed-in app

Status: Accepted

Context: The signed-in pages used dozens of one-off grays, mixed corner shapes, gray
primary buttons, and uppercase labels above headings. The user rejected the gray and
lavender look, compared rendered alternatives, and chose near-black with white as the
accent, with a shell modeled on the Linear screenshots they supplied.

Decision: `.app-shell` in app/web/src/app/app-shell.css defines the colors, lines, and
text levels for every signed-in page, and rules there use those variables instead of
literal colors. The sidebar sits on the page background and the content is an inset
panel with a border and rounded corners. White marks the one primary action on a
page. Color is reserved for status: amber for "needs review", red for "missing
evidence" and destructive actions, green for "active". Each status color appears next
to a text label. View switches and project tabs are pills. Requirement IDs use Geist
Mono. One `.row-list` style serves project, requirement, and member lists. The
dashboard shows each sample requirement's evidence as a progress ring with a count,
and as a checklist when the row is opened; the row of connected circles is removed.
The uppercase label above page headings is removed from signed-in pages.

The landing, sign-in, password, sign-in error, and policy pages use the same black,
white, and neutral grays: the lavender values in landing.css, public-pages.css, and
the unscoped `.scaffold-*` rules were replaced, and the lavender brand image is shown
in white through a CSS filter.

Consequences: New signed-in UI should use the variables. The public pages still use
literal colors and the landing page's own variables, not the `.app-shell` variables.
The browser icon keeps the original lavender mark. This replaces the visual reference
in ADR-020 and the palette in ADR-022.

ADR-028: A project is a framed workspace with tabs

Status: Accepted

Context: The project pages were unconnected placeholders that accepted any ID. The
user asked for a project working environment that is easy to extend.

Decision: app/web/src/app/projects/[projectId]/layout.tsx loads the project once per
request and frames every page under it with a breadcrumb and the tabs Overview,
Requirements, Members, and Settings. A project the user does not belong to, an unknown
ID, or an ID that is not a UUID shows the not-found page for every sub-route, matching
the API's 404 for non-members (ADR-024). IDs are checked for UUID shape before they
are placed in an API path. Loaders in app/web/src/lib/project-data.ts are cached per
request so the layout and its pages share calls. Overview shows the five most recently
changed requirements and a details panel. Requirements and Members are read-only
lists. Settings lets the owner rename the project and archive it after an explicit
confirmation, because the API has no unarchive. Creating a project now opens it
(this changes ADR-026, which returned to the list). The remaining planned project
pages render inside the same frame. Links to example projects are removed from the
sidebar, the dashboard, and the planned-page navigation, because they would now show
not-found.

Consequences: A new project section is a new folder under `[projectId]` plus one tab
entry. The not-found page for a project is sent with HTTP 200 because the loading
state has already started the response. Creating and editing requirements, managing
members, and the evidence views are still to be built. The owner's name comes from
the members list. The Activity panel shows only the creation event, the one event
the API can supply.

ADR-029: Failed API calls keep the user's place, and tests can make the API fail

Status: Accepted

Context: The project pages had no tests for a failing API, and testing them showed two
gaps: "Try again" on the error page re-rendered the failed result without asking the
API again, and a form submitted after the session ended showed the error page
instead of asking the user to sign in.

Decision: A failed page load shows the shared error page, and "Try again" uses Next's
`retry()` so the data is fetched again. A failing project section shows that error
inside the project frame; a failing project load shows it without the frame. A failed
create, rename, or archive keeps what the user typed and shows one message next to
the form: the API's field message for 400, an owner-only message for 403, an archived
message for 409 on rename, and a general message otherwise. When the error page
appears and the browser has no session, the user is sent to `/login` with `next` set
to the page they were on (this changes ADR-026). Browser tests reach the API through
scripts/test-api-proxy.mjs on port 5107, which forwards requests unless a test has
registered a fault for its own user: a status and body, a dropped connection, or a
delay. The proxy runs only in the test harness.

Consequences: The sign-in redirect needs one extra session request whenever an error
page is shown. Text typed into a form is lost when the session has ended. The proxy
reads the user ID from the token without verifying it, which is acceptable because
it only selects test faults and the API still verifies every token.

ADR-030: Requirements are created, edited, and archived inside the project's Requirements tab

Status: Accepted

Context: The API already supported requirements with ordered acceptance criteria and
versioned updates (ADR-024), but no page used it.

Decision: The Requirements tab lists a project's requirements and links to a create
page, a detail page, and an edit page, all inside the project frame (ADR-028). One
form component serves create and edit. Criteria are a list of text fields that can
be added and removed; a blank criterion is an error, not silently dropped, so the
position in an API field message always matches the field on screen. The edit form
sends the version it was loaded with. When the API refuses a save with 409, the
action reads the requirement again to say whether it was archived, changed by someone
else, or belongs to an archived project. Archiving a requirement asks for
confirmation because the API has no unarchive (ADR-050 later adds restore). Archived requirements and
requirements of archived projects stay readable and show no edit or archive
controls. A requirement opened under a different project's address shows not-found.
The author's name comes from the project's member list; someone no longer a member
is shown as "a former member".

Consequences: Criteria cannot be reordered except by removing and re-adding them.
After a conflict the user must reload and re-enter their change; there is no merge.
Every save gives the criteria new IDs (ADR-024). The planned evidence, review, and
history pages under a requirement are still previews and are not linked from the
detail page.

ADR-031: Projects have no members page; membership will belong to teams

Status: Accepted

Context: The user decided that every project must belong to a team, that only a team
configures a project, and that membership is managed on the team. Onboarding that
creates a user's first team is being built on a separate branch.

Decision: The project Members tab and the `/projects/{id}/members` and
`/projects/{id}/settings/members` pages are removed, along with the member count in
the project's details panel. This changes ADR-028. The API's member endpoints
(ADR-025) are unchanged and are still read for the owner's and authors' names.

Consequences: Until teams exist in the API, project membership can only be changed
through the API directly. Project ownership, the project list, and the owner-only
rules will need to change when projects move under teams.

ADR-032: A project connects one GitHub repository through the GitHub App

Status: Accepted

Context: The user chose a real GitHub connection for evidence. The GitHub App
`specthread` is also the app used for GitHub sign-in, so a signed-in GitHub user has
a token issued by it. An installation ID alone must not be trusted: anyone can guess
one.

Decision: A project has at most one repository, stored in `project_repositories`
(migration ProjectRepositories). The owner connects it in project Settings. The web
app reads the owner's GitHub token from their linked GitHub account through Better
Auth and sends it to the API for that one request; it is never stored by the API,
logged, or sent to the browser. The API lists repositories with
`GET /user/installations` and `GET /user/installations/{id}/repositories`, so GitHub
decides what the user can reach. Before saving, the API finds the chosen repository
in that installation with the user's token and confirms it can act as the app there
by creating an installation token. All GitHub calls go through `IGitHubClient`
(app/api/GitHub). New settings: `GitHub:AppId`, `GitHub:PrivateKey` (PEM; literal
`\n` accepted), `GitHub:AppSlug`, and optional `GitHub:ApiBaseUrl` for tests. No
Setup URL or webhook is used. Members read the connection; only the owner connects
or disconnects (ADR-041 later changes this to the team's Owner or an Admin); archived
projects cannot change it. GitHub being unreachable is 502,
missing or rejected app credentials 503, and a token or repository GitHub does not
accept 400 on the field.

Consequences: A user who signed up by email must link GitHub before connecting. The
web app's GitHub client ID must be this GitHub App's. The repository's name is a
snapshot from connection time and is not updated if it is renamed. Listing stops at
500 repositories. The API must be deployed with the migration applied before the web
app that calls it: against an older API, project pages show not-found. Linking
issues and pull requests, checks, releases, and webhooks are later slices.

ADR-033: Issues and pull requests are linked to a requirement as stored GitHub snapshots

Status: Accepted

Context: With a repository connected (ADR-032), a requirement needs the issues and
pull requests that implement it. The product must keep inspectable evidence
(ADR-004), and no webhook exists yet.

Decision: `requirement_evidence` (migration RequirementEvidence) stores one row per
linked issue or pull request: its kind, number, title, state (open, closed, or
merged), author, GitHub link, GitHub's created, updated, and closed times, the
repository it came from, who linked it, and when it was last read. Any project member
links an item by number, `#number`, or its github.com address, which must be in the
project's connected repository. The API reads the item from GitHub as the app
(installation token) before saving, so only items that exist can be linked. A
requirement holds at most 50 links and each item once. "Refresh" reads every linked
item of the connected repository again and saves only if all reads succeed; an item
GitHub no longer has keeps its last snapshot. Unlinking removes the row only.
Archived requirements and projects are read-only. Without a connected repository,
existing links stay readable but cannot change. A missing item is 400 on
`reference`; a duplicate, the limit, no repository, or an uninstalled app is 409 with
the reason in `detail`.

Consequences: Evidence is as fresh as the last refresh; nothing updates on its own
until webhooks exist. An installation token is created for every GitHub read and is
not cached. Commits, check results, and releases are not shown yet. Reconnecting a
different repository leaves earlier links as unrefreshable snapshots.

ADR-034: Commits are evidence, linked directly and shown inside pull requests

Status: Accepted

Context: The user's purpose for the product is that the changes made in commits
count as evidence, not only issues and pull requests.

Decision: A commit of the connected repository can be linked to a requirement by its
SHA (7 to 40 hex digits) or its github.com address, including the address of a commit
opened inside a pull request. The API reads it from GitHub as the app and stores the
full SHA, the first line of the message (at most 300 characters), the author
(GitHub account, otherwise the name written in the commit), the commit date, and the
lines added, lines removed, and files changed. A linked pull request now also stores
its totals (commits, lines added and removed, files changed), its latest commit's
SHA, and its first 100 commits as a JSON array, shown on demand. Migration
EvidenceCommits changes `requirement_evidence`: `number` and `state` become optional,
and `sha`, `additions`, `deletions`, `changed_files`, `commit_count`, and `commits`
are added. A check constraint requires a commit to have a SHA and no number or state,
and an issue or pull request to have a number and a state. A commit can be linked
once per requirement. Text made only of digits is read as an issue number. Refresh
reads issues and pull requests again but not commits, because a commit does not
change.

Consequences: A commit whose SHA is all digits and seven or more long must be linked
by its address. Files changed in a commit is the number GitHub lists, which it caps
for very large commits. Rolling the migration back deletes commit links. Check
results and releases are still to come; the pull request's latest commit SHA is
stored so check results can be read for it later.

ADR-035: Check results are stored with the commit or pull request they ran on

Status: Accepted

Context: A reviewer must be able to see which automated checks ran and what they
reported (docs/PROJECT.md). Linked pull requests already store their latest commit's
SHA (ADR-034).

Decision: When a pull request or commit is linked or refreshed, the API reads that
commit's check runs and its older-style commit statuses from GitHub as the app and
stores them on the evidence row (`checks`, `check_count`, `checks_read_at`; migration
EvidenceChecks). Each is normalized to a name, a result, a link, a completion time,
and whether it is a check run or a status. The result is one of: passed (success),
failed (failure, timed out, action required, error), running (not completed, pending),
skipped, cancelled, or neutral (anything else). "Passed" means only that a recorded
check reported success. The first 100 are stored, sorted by name, with GitHub's
total. A link is kept only when it points at github.com, so a status from an outside
CI service is listed without one. If GitHub will not let the app read either kind
(403 or 404), `checks` is stored as null and the item is still linked or refreshed;
if it can read one kind, that kind is shown. Any other GitHub failure stops the link
or the refresh as before. Refresh now also visits commits, for their checks only. The
GitHub client keeps an installation token for the length of one API request.

Consequences: A refresh makes more GitHub calls (five for a pull request, two for a
commit) and gets slower as links grow. Results are a snapshot: a running check stays
"running" until someone refreshes. A missing Checks or Commit statuses permission
shows as "Check results could not be read", not as an error. Reusing the token within
a request is not covered by a test. ADR-063 later reads every run of each check and every status a context
reported, so re-runs are kept, and only the newest run of each counts.

ADR-036: Every evidence link records its source, and AI may only suggest

Status: Accepted

Context: The user plans AI summaries and recommendations. The product boundary
(AGENTS.md) is that AI may suggest relationships or summaries while people inspect
the evidence and make the acceptance decision.

Decision: `requirement_evidence.source` is `manual` or `suggested` (default `manual`;
migration EvidenceChecks). `linked_by` is always a person: for a suggested link, the
person who confirmed it. The link endpoint ignores any `source` a caller sends and
writes `manual`; only a future "confirm a suggestion" endpoint will write
`suggested`. The requirement page names who confirmed a suggested link (ADR-054 later
names who added every link, and records additions and removals; ADR-056 adds the first
suggestions, from explicit references rather than AI). Rules for
the AI work that follows: suggestions are kept in their own store and enter
`requirement_evidence` only when a project member confirms them; AI never records a
review decision; every core flow works with AI unavailable or switched off; and AI
output shown to users is labeled as a suggestion and tied to the evidence it refers to.

Consequences: No AI code, provider, or suggestions table exists yet, and nothing can
create a `suggested` row except a direct database write. Rolling the migration back
loses the marker. Which model or provider to use is undecided.

ADR-037: Releases are evidence, and GitHub's history says which linked changes they contain

Status: Accepted

Context: The remaining evidence question in docs/PROJECT.md is whether a change was
associated with a release. The user chose to have SpecThread ask GitHub which linked
changes a release contains, so the answer does not rest on someone asserting it.

Decision: A published release of the connected repository can be linked to a
requirement by its tag or its github.com address. The API reads the release as the
app, resolves its tag to a commit, and stores the tag, name, pre-release flag,
author, publish date, link, and that commit's SHA. For every linked commit and merged
pull request it asks GitHub's compare endpoint whether that change is an ancestor of
the release's commit and stores the answers on the release row (`contains`, a map of
evidence ID to true or false). A commit is compared by its SHA. A merged pull request
is compared by its merge commit, now stored as `merge_sha`, because after a squash or
rebase merge the commit on its branch is not in the target branch's history. An
unmerged pull request is not compared. A commit GitHub no longer has is not included.
The comparison runs when a release is linked, when a commit or pull request is linked
while releases exist, and for everything on refresh. Migration EvidenceReleases adds
`tag`, `prerelease`, `merge_sha`, and `contains`, allows `kind = 'release'`, requires
a release to have a tag and no number or state, and allows each tag once per
requirement. A reference is read in this order: a number, a commit SHA, a github.com
link to an issue, pull request, commit, or release, and otherwise any text without
spaces up to 100 characters as a release tag. Releases have no check results.

Consequences: "Included" means the commit is in the history of the release's tag; a
change reverted before the release still counts. A tag made only of digits, or one
that looks like a SHA, must be linked by its address. Mistyped text is now answered
with "GitHub has no release tagged ..." where it used to be rejected as a format
error. Draft releases cannot be linked. One release costs two GitHub calls plus one
per linked commit and merged pull request, on link and on every refresh. Deployments
are not covered: the app lacks that permission. How a tag is resolved to a commit and
the compare statuses follow GitHub's documentation and have not been confirmed
against the real GitHub. Rolling the migration back deletes release links.

ADR-038: A person other than the author records the decision on a requirement

Status: Accepted

Context: docs/PROJECT.md asks for "recording a human review decision and note" and
for an answer to "Who accepted or rejected the available evidence, and when?" It is
also the human checkpoint that later AI assistance depends on (ADR-036). The user
chose that any project member except the requirement's author may decide, and that
a decision stays and is shown as outdated when the requirement changes afterwards.

Decision: A decision is `accepted`, `rejected`, or `more_evidence`, with a note of
up to 2,000 characters that is required unless the decision accepts. Any project
member may record one except the person who created the requirement, who gets 403
with the reason. An archived requirement or project takes none (409). The request
carries the requirement `version` the reviewer saw, and a different current version
is refused with 409, so nobody decides on text they have not read (the pattern of
ADR-030). Each decision is a new row in `requirement_reviews` (migration
RequirementReviews); rows are never changed or deleted through the API, and the
newest is the requirement's current status. A row stores the version reviewed and a
snapshot of the evidence links at that moment: each link's ID, kind, label (`#9`,
short SHA, or tag), title, and state. "Outdated" is computed, not stored: the
current version differs from the reviewed one, or the set of current evidence link
IDs differs from the snapshot. Refreshing evidence from GitHub keeps the IDs and so
does not make a decision outdated. The requirement list carries each requirement's
latest decision with `outdated`; the requirement itself does not, because its page
reads the full list of decisions. On screen "Accepted" means a person approved the
requirement; nothing says verified or proven.

Consequences: A project whose team has one member cannot record any decision; a
second person joins the team by invitation (ADR-040, ADR-041). ADR-058 later lets the
author decide, so this no longer holds. The author rule
looks only at who created the requirement, not at who edited it last. A decision
can be made with no evidence linked. Nothing is locked after acceptance: an edit or
a changed link marks the decision outdated and waits for a new one. There is no
assignment of reviewers, no notification, and no evidence policy; "My reviews" and
Inbox stay previews (ADR-057 later sets a fixed Evidence complete rule). The snapshot does not record check results or release
contents, and a refresh that changes a link's state does not mark the decision
outdated. ADR-051 later records the criteria version each decision was made against and
asks for confirmation before accepted criteria change. The list endpoint reads every decision of the listed requirements to find
the latest. Rolling the migration back deletes every recorded decision.

ADR-039: Teams foundation with member-only reads and one owner

Status: Accepted

Context: The user requested complete Teams implementation in successive vertical
slices on `feature/teams`, coordinating with Claude Code's `feature/visual-polish`.
The user selected compact team rows, a dedicated creation page, team-section tabs,
real sidebar links now, and Owner/Admin/Member roles with one owner.

Decision: The first slice exposes authenticated GET/POST `/teams` and GET
`/teams/{id}`. Creating a team saves the creator's membership in the same transaction.
Only a member can find or read a team; other callers get 404. The team has one
`owner_user_id`, and other membership roles are `admin` and `member`; the API derives
the owner's role from that single field. Names and descriptions reuse the existing
project/requirement text limits. EF's Teams migration adds `teams` and `team_members`,
with RLS enabled and browser-role grants revoked. No live migration or startup
migration is performed. Web pages use server-only API calls with Better Auth JWTs.
The sidebar reads a same-origin, session-checked endpoint. The layout and section
pages both verify membership so later navigation does not depend on a cached layout.

Consequences: Team creation, list/search, overview, and sidebar navigation use real
data. `/teams/new` opens the created team, whose tabs use the existing section URLs.
Admins are represented but cannot yet be appointed through an endpoint. Member
management, invitations, settings/activity, ownership transfer, and team project
access require user choices in their respective slices. No team membership changes
existing project permissions. Team-specific styling uses existing app tokens and a
CSS module; the shared sidebar patch changes its data rather than the visual system.

ADR-040: Team navigation, required first-team onboarding, and team-owned projects

Status: Accepted

Context: The user clarified the desired navigation using screenshots, paused changes,
chose the detailed behavior, and explicitly approved resuming the revised Teams plan.
This supersedes ADR-018's personal-project model and ADR-039's six-section Team Home.

Decision: Your teams has independently expandable groups, with Home and Projects
links and account-saved expansion preferences. Favorites are personal and sort first
within Your teams. Each team's menu contains Favorite/Unfavorite, Team settings,
Copy URL, Open archive, and Leave team. The archive contains that team's archived
projects. Owners/Admins restore from an archive row after confirmation naming the
project and team; Members see the archive without restore controls. Team Home has Overview and Members tabs; Overview shows name/description
in the main area and members/quick links on the right. Documents is separate future
work. The combined Projects view remains and groups accessible projects by team.

After the first verified sign-in, /onboarding requires a team name and optional
description in a focused page without workspace navigation. Successful creation
atomically saves the team, its Owner membership, and onboarding completion, then
opens Team Home. Completion lives in user_onboarding, not cookies or local storage.
The page proxy redirects incomplete accounts from protected pages, and the API
rejects project creation until completion. Duplicate initial submissions cannot
create two teams: the unique account completion key makes the losing transaction
roll back. Existing team members are backfilled as completed by the migration.
Completion survives loss of membership; invitation acceptance records it in the
same transaction as joining the invited team.

All projects belong to teams. Every team member can access those projects and
edit requirements. Only the team Owner and Admins create projects and manage project
names, settings, and archive/restore. This replaces per-project access membership;
TeamProjects adds a required project team foreign key and backfills one team per
legacy project. Access to projects and requirements is inherited from current team
membership. Legacy project membership writes return 410; member reads reflect the
team. Project responses include team ID/name, caller role, and active requirement
count; the historical ownerUserId remains creator provenance, not a permission. No shared database migration or deployment happens in this task.

Consequences: TeamNavigationOnboarding adds private member preferences and an RLS-
protected completion table without modifying Better Auth's schema. Member data is
read through membership-checked C# endpoints. Member controls and settings use the
agreed rules below. Archive restoration and invitation choices are recorded here.
Claude's visual-polish work remains separate.

Coordination refinement: Claude also owns the global `/projects` pages and
project creation/deletion UI. Teams work implements the team-specific compact
Projects table and C# team ownership/access contracts, leaving those web pages
untouched. Before applying the ownership migration, any existing project becomes
its own team, retaining its owner and members as that team's Owner and Members.
This preserves access without combining unrelated collaborators.

Membership refinement: Existing and new accounts join only after invitation
acceptance. Admins remove regular Members; only the Owner removes Admins. Nobody
removes the Owner. The Owner alone appoints/demotes Admins, using a role dropdown
and explicit Save button in each member row. Removing a member or leaving uses a
confirmation dialog naming the person/team and an explicit Remove/Leave button.
The Owner must transfer ownership before leaving. Transfer can select any existing
member, requires confirmation naming the team and recipient, and makes the previous
Owner an Admin. Settings is one page: name/description with Save, then ownership
transfer and Leave team. Owners/Admins edit name and description; transfer is
Owner-only. Invitations are designed in their own slice.

Invitation refinement: Invite people opens an email/role dialog from Members; View
invitations opens a compact table with email, role, inviter, expiry, status, Resend,
and Revoke. Only Owners/Admins access management; Owners manage Admin/Member
invitations and Admins manage Member invitations. Delivery uses the existing email
service and offers immediate Copy link. Links last seven days. Resend rotates the
secret and invalidates the previous link. Acceptance requires the inviter's current
permission, a verified account matching the invited email, and completes onboarding
atomically with membership. New accounts accepting an invite do not name a separate
initial team. Acceptance uses a focused full-page screen matching onboarding,
showing team name, inviter, invited email, role, and Accept invitation. Sign-in and
signup preserve that destination. Token previews are public but grant no access;
only acceptance by the verified matching account completes setup. Unavailable links
and wrong accounts do not bypass onboarding. Accepted links cannot rejoin a removed
member. Only SHA-256 hashes of random 32-byte invitation secrets are stored.

ADR-041: After the merge with teams, project work follows team roles

Status: Accepted

Context: The projects, requirements, evidence, and review work (ADR-026 to ADR-038)
and the teams work (ADR-039, ADR-040) were built on separate branches from the same
commit. The first assumed a project has one owner and its own members; the second
made every project belong to a team, with access from team membership and
management by the team's Owner and Admins. The user's decision is that a project is
always owned by a team and a user always has a team from onboarding.

Decision: Team rules win wherever the two met. A project is created in a team the
user owns or administers: the create form asks for the team, offers only those
teams, and can be opened for one team with `/projects/new?team=<id>`, which the
team's project list links to. Connecting or disconnecting a project's GitHub
repository needs the team's Owner or an Admin, like renaming and archiving a
project (this changes ADR-032, which allowed only the project's creator). The web
decides what to show from the project's `teamRole`, not from `ownerUserId`, which
is now only who created the project. Review decisions are unchanged: any member of
the project's team except the requirement's author (ADR-038). The decision numbers
of the teams work were changed from 026 and 027 to 039 and 040 because both
branches had used 026 and 027.

Consequences: A second reviewer now joins by accepting a team invitation;
`POST /projects/{projectId}/members` answers 410, so the workaround named in ADR-038
is gone. A team Member cannot create a project or connect a repository and is told
why. The two branches' migrations interleave by timestamp; EF applies them in that
order and each applies cleanly because the evidence and review tables only refer to
projects and requirements. TeamProjects turns each existing project into its own
team, so projects created before the merge appear as one team per project. The
team pages keep the styles they were built with and have not been brought into the
black-and-white system of ADR-027.

ADR-042: Remember finished setup in a signed cookie, and read page data once per render

Status: Accepted

Context: The page gate (ADR-023) asked the API whether first-team setup was finished
on every navigation, including link prefetches. Each check exchanged the session for
a token and made a call to the API host, so every signed-in page waited on the API
even when the answer could not have changed. Server pages also exchanged the session
for a token once per API read, and loaded the data a page shows one read after another.

Decision: After the API answers that setup is finished, the gate sets the HttpOnly,
SameSite=Lax cookie `specthread.onboarded`, holding the user ID and an HMAC-SHA256 of
it keyed by BETTER_AUTH_SECRET (`app/web/src/lib/onboarding-cookie.ts`). A cookie that
verifies for the signed-in user skips the API call; any other value falls back to
asking the API. Finishing setup is permanent (the API only adds that record), and the
API still refuses to create projects before it, so a forged or stale cookie can at
most skip the redirect to /onboarding. Within one server render, `apiFetch` exchanges
the session for a token once, team pages look up the session once, and pages start
the API reads they need together rather than in sequence.

Consequences: Only the first signed-in navigation in a browser asks the API about
setup. Rotating BETTER_AUTH_SECRET invalidates the cookie, which costs one API call
per user. The API answers and authorizes every read as before, so the parallel reads
change no access rules; a requirement in another project still shows the not-found
page before anything renders.

ADR-043: No token on every session read, and small database pools

Status: Accepted

Context: Pages took about two seconds against the hosted database. Counting database
statements for one page view in the browser-test stack showed that, besides the work
ADR-042 removes, the jwt plugin signed a token on every session read (reading the
signing key each time) and returned it in a header nothing used. Separately, the dev
server's log showed Supabase refusing connections ("max clients reached in session
mode ... pool_size: 15"): the web opened up to 10 connections per copy of its auth
module (the page gate and the pages each had one, and every dev reload added another)
and the API up to 100, against 15 shared by every running copy of both.

Decision:
- The jwt plugin no longer signs a token on every session read
  (`disableSettingJwtHeader`). Tokens are created only where the server calls the API
  (`app/web/src/lib/api.ts`), so the browser is no longer handed a token for the API.
- One auth instance, and so one database pool, per web server process
  (`app/web/src/lib/auth.ts` keeps it on `globalThis`). A change to the auth setup
  needs a dev server restart to take effect.
- The web's pool holds at most 4 connections (`auth-config.ts`). The API's holds at
  most 5 unless the connection string sets its own `Maximum Pool Size`
  (`app/api/Program.cs`). Requests beyond the cap wait for a free connection.

Consequences: Access rules are unchanged. The caps make running out of the session
pooler's 15 connections unlikely, not impossible, when local development, Vercel, and
Render share it; Supabase's transaction pooler (port 6543) is the lasting fix for the
running apps and is not set up or tested. An earlier version of this work also cached
API tokens for 60 seconds and finished onboarding for an hour in server memory; ADR-042
replaced both, so the statement counts measured with that version (dashboard 170 to
27, requirement page 300 to 69) have not been measured again for this combination.

ADR-044: CI applies migrations after a merge, then deploys the API

Status: Accepted

Context: Migrations were applied by hand (`dotnet ef database update` or the scripts in
docs/schema), and Render deployed the API on every commit to `main` by itself. Each
migration had to reach Supabase before the API that needs it, so a merge meant a manual
step that was easy to forget or to do in the wrong order. ADR-007 forbids applying
migrations on API startup and any second migration history.

Decision: The CI job `deploy-api` (.github/workflows/ci.yml) runs on pushes to `main`
only, after `verify` and `api-image` pass. It builds an EF Core migration bundle, applies
the pending migrations to Supabase with the `DATABASE_MIGRATION_CONNECTION_STRING`
secret, and then calls Render's deploy hook (`RENDER_DEPLOY_HOOK_URL`) with `ref` set to
the same commit. Both secrets live in the GitHub environment `api-deploy`, not in the
environments Render and Vercel create for their own deployments. Render's auto-deploy is
off (`autoDeployTrigger: off` in render.yaml). One deploy runs at a time and is never
cancelled partway through. EF remains the only migration history.

Consequences: A merge reaches the API only after its checks pass and its migrations are
applied; a failed migration stops the job and nothing is deployed. Between the migration
and the new API starting, the previous API runs against the new schema, so every
migration must work with the API version already running: drop or rename a column only
after a deploy that no longer uses it. Rollback stays manual (`dotnet ef database update
<previous migration>` or the matching rollback script). If the job is skipped or fails,
deploy the API from the Render dashboard only after the migrations are applied. The web
app still deploys from Vercel on merge, independently of this job.

ADR-045: A failed setup check is logged and skipped, not fatal

Status: Accepted

Context: The page gate (ADR-023) asks the API whether first-team setup is finished until
the cookie of ADR-042 exists. When that call failed (the API unreachable, misconfigured, or
rejecting the web app's tokens), the gate threw, and every signed-in page answered a bare
500. On spec-thread.com the landing Dashboard link then did nothing and team pages showed
"Internal Server Error".

Decision: When the setup check fails, the gate logs the status (or the error and its cause)
and lets the page render without setting the cookie, so the next navigation asks again.
The session check before it is unchanged and still fails closed. This refines ADR-042,
which assumed the check succeeds.

Consequences: Pages that need the API show their own error states instead of a bare 500.
While the API is failing, a user who has not finished setup can open workspace pages
instead of being sent to /onboarding; the API still refuses project creation before
setup, so this changes no access rule.

ADR-046: Serve the web app next to its data, and absorb brief failures

Status: Accepted

Context: On spec-thread.com pages sometimes showed their error state, and a refresh loaded
them; pages were also slow. The web app ran in Vercel's default region (Washington, D.C.)
while Supabase (us-west-2) and the Render API (oregon) are in Oregon, so each of a page's
sequential database and API calls crossed the country. Every Vercel instance and preview
opened its own pool against the session pooler, which allows 15 connections in total.
`apiFetch` had no timeout or retry, an idle connection the database dropped crashed the
process through pg's unhandled "error" event, and the sidebar replaced a team list it
already showed with an error whenever a refresh failed.

Decision: Run the web app's server code in Vercel's `pdx1` region. Connect the deployed web
app through Supabase's transaction pooler (port 6543), with at most 4 connections per
instance and a 10-second idle timeout; the API keeps the session pooler. Handle the pool's
"error" event by logging it. `apiFetch` gives every call a 10-second timeout and retries a
GET once, after 300 ms, on a network error, a timeout, or 500/502/503/504; writes are never
retried. The token exchange is retried once the same way. The sidebar keeps a list it
already shows when a refresh fails, and retries a failed first load once.

Consequences: Fewer cross-country round trips per page, and a brief failure costs a
300 ms retry instead of an error page. A GET that fails for good takes one retry longer to
show its error. Vercel's `DATABASE_URL` must point at port 6543; the region must follow
the database and API if they move.

ADR-047: Project reference documents stored in PostgreSQL, in a Documentation tab

Status: Accepted

Context: Teams need one place in each project for reference documents (PDF, DOC, DOCX)
that everyone on the project's team can read; requirements will cite them in a later
task. The user chose PostgreSQL storage over Supabase Storage to avoid a new service and
secret. The web runs on Vercel, whose functions accept and return at most 4.5 MB bodies,
and browsers reach the API only through Next.js (ADR-024).

Decision: Metadata lives in `documents` and the bytes in `document_contents` (bytea, one
row per document), so lists never read file contents. Files are at most 4 MiB
(4,194,304 bytes) and must be .pdf, .doc, or .docx; the API checks that the file starts
with that format's signature (`%PDF-`, the OLE header, or the ZIP header) and stores a
content type derived from the extension, never the client's. File names lose any path
and control characters and are at most 255 characters; titles are optional (default:
the file name without its extension), at most 200. Database check constraints repeat
the type and size rules. Any member of the project's team uploads (multipart
POST /projects/{id}/documents), lists, downloads, and archives, like requirements
(ADR-041); writes lock the project's team as other project writes do. There is no
delete. Archived documents leave the list but stay downloadable, and archived projects
refuse uploads and archiving (409). Downloads are attachments with
`X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`. The upload
endpoint disables antiforgery because the API authenticates bearer tokens, not cookies.

In the web, Documentation is a project tab (ADR-028) with a list, an upload page, and a
page per document with its download link and the archive action, which asks for
confirmation. A Next.js route handler reads each download in full within the API call's
timeout, so a failed transfer returns 502 rather than a truncated file, and answers 404 when the
document belongs to a different project than the address says. Server actions accept
5 MB bodies for the upload form. `apiFetch` sets a JSON content type only for string
bodies, so multipart uploads keep their boundary.

Consequences: Files count against the database size (500 MB on Supabase's free plan),
and archiving frees nothing; a size report or purge job may be needed later. Larger
files need direct-to-storage uploads, which would supersede this decision. DOC and DOCX
contents beyond the header are not inspected, and files are not virus scanned. A
download reads the whole file into API and web memory, which the size limit bounds, and costs
two API calls from the web (metadata, then content). Requirement references to
documents (since added by ADR-049), search, renaming, and unarchiving are future work. Migration
ProjectDocuments adds both tables with RLS on and browser grants revoked; CI applies it
(ADR-044).

ADR-048: Writes that read GitHub lock the team only to save, and get a longer web timeout

Status: Accepted

Context: Requirement, project, and document writes lock the team row so they cannot
commit into a project being archived or for a member being removed (ADR-040, ADR-047).
Evidence link, refresh, and unlink, review decisions, and repository connect and
disconnect did not, and a refresh that met a concurrent unlink failed with an unhandled
500. Two links at once could also pass the 50-link limit. Separately, the web app gave
every API call 10 seconds (ADR-046), while a refresh makes several GitHub calls per
linked item and one per release and change pair, so refreshing a requirement with
many links failed in the browser.

Decision: Every evidence, review, and repository write runs in a transaction that locks
the project's team and then re-reads membership and archived state, through
`RequirementEndpoints.LockForMember` or `ProjectEndpoints.LockProjectForCaller`.
Writes that read GitHub (link, refresh, connect) read it first, without the lock, so
a slow GitHub never holds up the team's other writes; they then lock, check again
that the caller is a member, nothing is archived, and the same repository is still
connected, and save. Link counts the links again under the lock. A row that changed
or disappeared while GitHub was being read answers 409 ("reload and try again")
instead of saving partial results. `apiFetch` accepts a per-call `timeoutMs`; link and
refresh use 55 seconds, and the requirement page sets `maxDuration = 60` so Vercel lets
its server actions run that long. Every other call keeps the 10-second limit and the
GET retry.

Consequences: A write can wait briefly for another write in the same team. A refresh
that loses a race is refused, not merged, so the user refreshes again. The first refresh
of a requirement with many releases and many merged pull requests can still approach
the 55-second limit, because each release and change pair is a GitHub compare call;
later refreshes reuse earlier "included" answers. No schema change.

ADR-049: Requirements need a criterion and link project documents in the requirement form

Status: Accepted

Context: The "create a requirement" story (docs/PROJECT.md) says a requirement can't be
saved without a title and at least one acceptance criterion, and records who created it
and when. The API accepted zero criteria, and the requirement page showed when it was
updated but not when it was created. The team also asked for requirements to link the
project's reference documents (ADR-047), which that decision left for later.

Decision: Create and save refuse an empty `acceptanceCriteria` with 400 on that field,
and the web form checks the same rule; a form with no criteria starts with one empty
row. The rule lives in the API, not a database constraint, because it counts rows. The
page shows "Created by <name> on <date>" from the stored `created_by` and `created_at`.

Documents are linked in the requirement form and saved with the requirement, like its
criteria: `POST` and `PUT` take `documentIds`, and `PUT` replaces the list. A link
belongs in the requirement's version, so changing links raises the version and marks
an earlier review outdated, as other edits do. Links live in `requirement_documents`
(requirement, document, `linked_by`, `linked_at`); a save keeps the rows of documents
that stay linked and adds or removes only the difference, so each link records who made
it and when. A requirement links at most 20 distinct documents, all from its own
project, checked under the team lock. Only active documents can be newly linked. A
document archived after it was linked stays linked, is marked archived on the page and
in the form, and is unlinked by unticking it. `Requirement` responses carry the linked
documents' metadata, ordered by title.

Consequences: Existing requirements with no criteria stay readable but need one before
their next save. Linking or unlinking a document needs a full requirement save and a
new version; a separate link endpoint, as for evidence, would supersede this if links
need to change without editing the requirement. A document's page does not yet list the
requirements that link it. Migration RequirementDocuments adds the table with RLS on
and browser grants revoked; CI applies it (ADR-044), and its rollback removes only the
links.

ADR-050: Requirements record their last editor, list archives on request, and can be restored

Status: Accepted

Context: The requirements story asks that edits save the editor's name and a timestamp,
that archived requirements leave the default list but still open read-only, and that
they can't be edited or reviewed until restored. Requirements stored only when they
were last changed, the web had no way to list archived ones, and archiving could not be
undone (ADR-024).

Decision: `requirements.updated_by` records who saved the current version, next to the
existing `updated_at`; create and every save set both. Only the latest edit is kept;
an edit history was considered and deferred (the user's choice). The column is
nullable so that the API still running during a deploy (ADR-044) can keep creating
requirements; the migration backfills existing rows with their creator, and the API
reports the creator for any row left empty. The page reads "Updated by <name> on <date>".

`GET /projects/{id}/requirements` stays active-only by default and takes
`archived=true` for archived ones, like team projects; the Requirements tab links to an
Archived view. `POST /requirements/{id}/restore` clears `archived_at`. Any team member
restores, as any member archives (ADR-041), and both are refused in an archived
project. Restoring does not raise the version or change the last editor, so a review
that was current before archiving still is. While archived, saves, evidence changes,
and review decisions keep answering 409.

Consequences: Who made earlier edits, and what they changed, is not recorded; a
history table would extend this (ADR-051 later keeps every version of the criteria, though
not of the title or description). Archiving is no longer final, so anyone in the team can
undo it. Migration RequirementUpdatedBy adds the column, its index, and a foreign key to
`user`; its rollback drops only the column.

ADR-051: Acceptance criteria are versioned, and changing accepted criteria needs confirmation

Status: Accepted

Context: Two stories from the scenario "Changing a requirement after its code was
merged". Danielle (Tech Lead) wants a warning before editing the criteria of an Accepted
requirement, so a client's approval is not silently changed: the warning explains that
the acceptance applies to the previous criteria; confirming returns the requirement to
needing review with the earlier decision kept in its history; cancelling changes
nothing. Robert (Client Reviewer) wants every saved change to the criteria kept as a
timestamped version, each decision to show the version it was made against, and earlier
versions to open read-only. Criteria rows were replaced on every save, so earlier text
was lost (ADR-024), and decisions stored only the requirement version (ADR-038).

Decision: `requirement_criteria_versions` keeps each requirement's criteria as an
ordered JSON array of texts, numbered from 1, with who saved it and when. Creating a
requirement writes version 1; a save writes the next version only when the ordered,
trimmed texts differ from the latest, so title, description, and document changes do
not. Rows are only added. `requirement_reviews.criteria_version` records the version a
decision was made against. Members read the versions through
`GET /requirements/{id}/criteria-versions` and `/criteria-versions/{number}`; archived
requirements stay readable.

When the latest decision is `accepted` and was made against the current criteria
version, a save that changes the criteria is refused with 409 and
`code: "accepted_criteria_change"` unless it sends `confirmCriteriaChange: true`. The
form shows the warning before sending anything: who accepted which version and when,
that the acceptance applies to the previous criteria, and that saving will need a new
review. "Keep editing" closes it and sends nothing; "Save and request a new review"
saves with the confirmation. The 409 also catches an acceptance recorded after the form
was loaded. No decision row is written on confirmation: "needs review" is derived, like
"outdated". The list's `review.criteriaChanged` is true when the latest decision's
criteria version differs from the current one, and the list then shows "Needs review"
(amber, ADR-027) instead of the decision; the requirement page explains it and links
the decision to the version it was made on. The earlier decision stays in the history
unchanged. Only the latest decision counts: after a newer rejection, criteria change
without confirmation.

The migration is additive so the API still running during a deploy keeps working
(ADR-044): the review column is nullable. It writes version 1 for every existing
requirement from its current criteria, credited to the last editor at `updated_at`, and
stamps version 1 on decisions made on the current requirement version, which saw those
criteria; other decisions stay unstamped and read "Criteria version not recorded".

Consequences: A requirement the previous API saved during a deploy has criteria that no
version holds; the next save or decision first adds a catch-up version credited to its
last editor, and a decision the previous API recorded has no criteria version. Only
criteria are versioned; earlier titles and descriptions are still not kept. Reordering
criteria makes a new version and so needs a new review. The Requirement history page
now lists the versions with the decisions made on each. Migration
RequirementCriteriaVersions adds the table (RLS on, browser grants revoked) and the
column; its rollback drops both, losing every version and every decision's stamp.
Migration RequirementCriteriaVersionTexts then limits `criteria` to an array of strings,
since nothing else can be read back; its rollback restores the array-only check.

ADR-052: Requirements can be marked as follow-ups of other requirements

Status: Accepted

Context: From the same scenario, Danielle wants to mark a requirement as a follow-up of
another so later changes are traceable without rewriting what was accepted: a
requirement can reference one or more related requirements in the same project, both
show the relationship with a link to the other, and adding or removing it is recorded
with a name and a timestamp. The user chose a directional "follow-up of" link over a
symmetric "related" one.

Decision: `requirement_follow_ups` holds one row per link, from the follow-up to the
requirement it follows up, with who linked it and when. `requirement_follow_up_events`
records every add and remove with the person and time; its rows are only added. Any team
member links (`POST /requirements/{id}/follow-ups { originalRequirementId }`) and unlinks
(`DELETE /requirements/{id}/follow-ups/{originalId}`) under the team lock (ADR-048). The
other requirement must be in the same project and active; a requirement can't follow up
itself, a link can't be added in both directions, and a requirement follows up at most
20 others (400). An existing link, or an archived requirement or project, is 409. The
GET returns the links both ways and every change touching the requirement, newest
first. The requirement page shows "Follow-up of" with Remove and an add control, and
"Followed up by", each linking to the other requirement; the history is on the page and
on the Requirement history page. Links do not change either requirement's version, so
they never make a decision outdated.

Consequences: Only direct links are shown; chains are followed one page at a time. An
archived original stays linked and is marked Archived. The history shows current titles,
not the titles at the time. Migration RequirementFollowUps adds both tables (RLS on,
browser grants revoked); its rollback drops them, losing the links and their history.

ADR-053: One milestone label per requirement, and a fixed Evidence complete rule

Status: Accepted

Context: Danielle (Tech Lead) and Angela (Instructor), in the scenarios "Signing off a
contract milestone" and "Checking student team progress", want to review one set of
requirements at a time: a requirement can be assigned to one milestone or sprint label,
the list can be filtered by it, and the filtered list shows how many are Evidence
complete and Accepted. No evidence policy existed, so "Evidence complete" was only
product language (docs/PROJECT.md). The user chose a free-text label over a managed
milestone list, and a fixed built-in rule over a configurable policy.

Decision: `requirements.milestone` holds an optional label of up to 100 characters,
trimmed, empty meaning none. It is set when creating a requirement or through
`PUT /requirements/{id}/milestone`, which any member can call. Setting it is not an
edit: the version and last editor stay, so no decision becomes outdated.
`GET /projects/{id}/requirements?milestone=` filters by exact label and combines with
`archived=true`; `GET /projects/{id}/milestones` lists the labels on active requirements
for the filter and for suggestions. Each listed requirement carries `milestone` and
`evidenceComplete`.

A requirement is Evidence complete when at least one pull request or commit is linked,
the checks of every linked pull request and commit could be read, none of them failed,
is still running, or was cancelled (passed, skipped, and neutral are fine), and at least
one passed. Issues and releases neither count nor block. The rule lives in the API
(`EvidencePolicy`), not the web, and stays separate from Accepted (ADR-004). The list
shows counts above the rows ("Sprint 1 · 2 requirements · 1 Evidence complete · 1
Accepted"); Accepted counts a latest decision of accepted that is neither outdated nor on
earlier criteria.

ADR-057 replaces the Evidence complete rule above; it was not a team decision.

Consequences: Labels match exactly, so "Sprint 1" and "sprint 1" are two milestones;
the suggestions reduce that. There is no milestone record, date, or rename; the
Milestones page stays a placeholder. The rule is a fixed stand-in until a configurable
evidence policy exists, and check results are as fresh as the last GitHub refresh.
Migration RequirementMilestone adds the column and its check; its rollback drops it,
losing every label.

ADR-054: Evidence links are found by title and every change to them is recorded

Status: Accepted

Context: The story "link GitHub issues and pull requests to a requirement" (Danielle,
Tech Lead; "Design the Box" F2) asks that an issue or pull request can be found by number
or title; that each link shows the item's title, state, and author; that each link
records who created it and when; and that a link can be removed with the removal
recorded. Links were made by number, SHA, tag, or address only (ADR-033), who linked
an item was shown only for confirmed suggestions (ADR-036), and removing a link deleted
it without a trace. The user chose GitHub's search over filtering recent items, and a
history of both additions and removals over removals only.

Decision: `GET /requirements/{id}/evidence/search?q=` asks GitHub's search API
(`/search/issues`, through `IGitHubClient`) with the installation token for issues and
pull requests of the connected repository whose titles contain every word, open or
closed, at most 20, with number, kind, title, state (merged from the pull request's
`merged_at`), author, and whether each is linked. Every word is quoted, so text such as
`repo:other/x` is searched for rather than read as a qualifier that could reach
another repository of the installation, and results whose repository is not the
connected one are dropped. Nothing is stored; a result is linked through the existing
link endpoint by its number, which reads the item from GitHub as before. On the
requirement page a "Find by title" field lists the results with a Link button, or
"Linked" for one that is.

`requirement_evidence_events` records each link added and removed with the person,
the time, and the link's kind, label ("#9", a tag, or a short SHA), and title as they
were, so the history outlives the link; rows are only added. Linking and unlinking
write it under the team lock in the same transaction as the link; refreshing does not.
`GET /requirements/{id}/evidence/history` lists it newest first. Each linked item now
shows "Linked by <name> on <date>" ("Suggested, confirmed by" for a suggestion), and the
changes appear under the evidence and on the Requirement history page.

Consequences: Search uses the repository name saved at connection (ADR-032), so after
a rename it finds nothing until the repository is connected again; GitHub's search
also lags new items by a short time and is rate limited (about 30 searches a minute per
installation), which shows as 502. Search matches words, not exact phrases. Links made
or removed by the previous API during a deploy are not recorded. Migration
RequirementEvidenceEvents adds the table (RLS on, browser grants revoked) and starts it
with an "added" event for every existing link, from its `linked_by` and `linked_at`; its
rollback drops the table and loses the history, including every removal.

ADR-055: OpenTelemetry to Grafana Cloud, off unless configured, with redaction by design

Status: Accepted (IP handling amended by ADR-060)

Context: The team could not see how requests behave in production or under load: which
queries a page runs, where time goes between Vercel, Render, and Supabase, what fails, and
what an account or IP address has been doing when abuse is suspected. ADR-043 counted SQL
statements by hand. Vercel Hobby keeps runtime logs about an hour and cannot export them;
Render's free plan has no metrics history. Jacob proposed Grafana, Jaeger, and Sentry. The
team chose Grafana Cloud's free tier for all three signals, with Jacob owning the Grafana
stack and the Vercel/Render owner setting its variables; recording the user ID only (no team
ID), and the client IP on web traces; and naming Grafana Labs and IP addresses on the privacy
page. Jaeger would duplicate Tempo; Sentry is deferred.

Decision: Both apps use OpenTelemetry and export OTLP over HTTP/protobuf to the endpoint in
`OTEL_EXPORTER_OTLP_ENDPOINT`, with credentials in `OTEL_EXPORTER_OTLP_HEADERS`. Unset or
blank means off: nothing is registered, so tests and CI are unaffected. The API
(`app/api/Observability/ObservabilitySetup.cs`) sends traces (ASP.NET Core, HttpClient,
Npgsql), metrics (hosting, Kestrel, HttpClient, runtime, Npgsql pool), and logs (framework
categories at Warning and above); `/health` is not traced; an endpoint that is not an HTTP(S)
URL stops startup. The web app (`app/web/src/instrumentation.ts`) sends traces through
`@vercel/otel` with its own exporter, because the library's default would also send unredacted
spans and would send to localhost:4318 even without an endpoint. Trace context goes to the API
origin only. Production only: Vercel Preview deployments do not send telemetry. Web server
logs stay in Vercel.

Redaction is by design, not by list of routes: the API replaces `url.path` with the route
template; the web exporter drops raw path and query attributes and cuts every URL to its
scheme and host. No bodies, headers, emails, names, or SQL parameter values are recorded. The
caller is `user.id` (the Better Auth ID); the web root span carries `client.address` from
Vercel's `x-real-ip`, read only on Vercel. Neither is ever a metric label. Guard tests send
telemetry to a fake OTLP receiver and fail if a token, email, name, or session token appears.
A pinned `grafana/otel-lgtm` container is the optional local viewer. docs/OBSERVABILITY.md has
the conventions.

Consequences: Production traces and metrics are kept 14 days on the free tier, which also
limits metric series (10,000), and active Grafana users (3 a month); durable performance
history needs another store (planned: load-test summaries). IP addresses and user IDs sent to
Grafana Labs are personal data, named on the privacy page; exports must stay team-only. A
leaked OTLP token can only write telemetry. The browser suite now runs with telemetry on
against the fake receiver, so instrumentation problems surface in tests. Rollback: delete
`OTEL_EXPORTER_OTLP_ENDPOINT` on Vercel and Render and redeploy; no code or migration change.

ADR-056: Links are suggested from closing references, and a link can move between requirements

Status: Accepted

Context: Two stories for Danielle (Tech Lead). From "Design the Box" F2 and the MVP scope:
suggest links from explicit references such as "Closes #184", labeled "Suggested" and not
counted as evidence until confirmed, with each confirmation or rejection recorded by name
and time. From the scenario "Changing a requirement after its code was merged": move a
wrongly linked pull request to the correct requirement, with both timelines showing the
change, who made it, and when. ADR-036 reserved `source = suggested` and said suggestions
live apart from evidence. The user chose scanning on request over webhooks, rejections
that stay rejected, and moving any linked item rather than only pull requests.

Decision: Suggestions are deterministic; no AI is involved. For each issue linked to a
requirement, the API reads the issue's GitHub timeline for cross-references from pull
requests of the connected repository, and keeps those whose description uses a closing
keyword for that issue: close, fix, or resolve in GitHub's forms, before `#N`,
`owner/name#N`, or the issue's address. A plain mention is not enough. This runs on
`POST /requirements/{id}/evidence/suggestions/scan` ("Find suggestions") and on Refresh.
No webhook is added, so ADR-032 stands.

`requirement_evidence_suggestions` holds them, one row per requirement and pull request,
with the item as read and the reference found ("Closes #184"); the description itself
is neither stored nor logged. Nothing that counts evidence reads this table: the
evidence list, `evidenceCount`, Evidence complete (ADR-053), review snapshots, and
"outdated" (ADR-038) all see only `requirement_evidence`. Any member confirms or rejects.
Confirming reads the pull request from GitHub and links it like any link, with
`source = suggested`. Each decision stays on the row with who and when, and as a
`confirmed` or `rejected` event in the history (ADR-054). A decided row is never suggested
again; a rejected pull request can still be linked by hand. Undecided rows that a
complete read no longer finds are dropped, and linking the pull request by hand drops its
suggestion. A read that stopped at the timeline limit drops nothing, because it can't tell.
Because GitHub is read outside the team lock, nothing is saved if the linked issues
changed meanwhile (409).

`POST /requirements/{id}/evidence/{evidenceId}/move` moves any link to another active
requirement of the project, in one transaction under the team lock. It needs a connected
repository, as the page already says of changing links. Under the lock it confirms that
the link is still on the source and the target's links are the ones compared, and
answers 409 otherwise, so a concurrent change is not overwritten. The row keeps its
ID, so the decisions on both requirements become outdated; `linked_by` and `linked_at`
become the mover and the time, and `source` becomes `manual`. Each history gets an event,
`moved_out` and `moved_in`, naming the other requirement. A moved change is compared
with the target's releases, and a moved release with the target's changes. A pull
request moved away is recorded as rejected for the requirement it left, or the same
closing reference would suggest it straight back. An earlier decision on it stays as it
was made, and already prevents that.

Consequences: Suggestions appear only when someone asks or refreshes, so a pull request
opened later waits for that. Only pull request descriptions are read: commit messages,
comments, and references without a closing keyword are not, nor are pull requests that
reference an issue not linked to the requirement. The timeline is read to 500 events per
issue. Refresh makes one more GitHub call per linked issue and fails if that read fails.
Migration RequirementEvidenceSuggestions adds the table (RLS on, browser grants revoked),
widens the event actions, and adds `other_requirement_id`. Its rollback drops the table,
keeps a move as a removal and an addition and a confirmation as an addition, and deletes
rejected events, which have no earlier form.

ADR-057: Evidence complete needs an issue, a merged pull request with passing checks, and a release

Status: Accepted

Context: ADR-053's rule for "Evidence complete" (linked code with passing checks; issues
and releases neither count nor block) was written during development without a team
decision. The team's rule is the one in Jira story US-14 (SPEC-22): the default policy
requires a linked issue, a merged pull request, passing checks on its final commit, and a
recorded release; a requirement missing any part shows which part; and Evidence complete
is shown separately from Accepted. This decision replaces ADR-053's rule; the rest of
ADR-053 (milestone labels) stands.

Decision: `EvidencePolicy` in the API lists the parts a requirement's evidence does not
meet, in this order: `issue` (no issue is linked, in any state); `merged_pull_request` (no
linked pull request is merged); `passing_checks` (a merged pull request's stored checks,
which are those of its final commit (ADR-035), could not be read, include none that passed,
or include one that failed, is still running, or was cancelled; passed, skipped, and neutral
are fine); and `release` (a merged pull request is not in the history of any linked release,
as compared through GitHub (ADR-037)). Every merged pull request must meet the last two.
Without a merged pull request, `passing_checks` and `release` are missing too. A requirement
is Evidence complete when nothing is missing. Linked commits and unmerged pull requests
neither count toward nor block it. The requirement list and a single requirement both carry
`evidenceComplete` and `evidenceMissing`. The list row shows "Evidence complete" or the
missing parts in short; the requirement page lists each part of the rule as Met or Missing
in its Evidence section, apart from the Review section, where acceptance stays a person's
decision (ADR-004, ADR-038).

Consequences: Requirements that were Evidence complete under ADR-053 with only commits, or
without an issue or a release, no longer are, and counts on the list fall until those links
are added. A release counts only once GitHub has confirmed it contains the merged pull
request; a pull request merged after it was linked counts once the evidence is refreshed,
as its state and merge commit are a snapshot (ADR-033, ADR-037). Check results are as fresh as the last refresh. During a deploy the web may
read the previous API, whose list sends `evidenceComplete` under ADR-053's rule and no
`evidenceMissing`: the web then shows no evidence status rather than the old claim. The rule
is still fixed; a configurable policy per project would be a later decision. No migration.

ADR-058: Reviewer and Observer team roles, and authors may decide on their own requirements

Status: Accepted

Context: Two user stories need read-mostly access. A tech lead wants a client to read
requirements and record review decisions without editing requirements or links, so the
client can sign off a contract milestone safely. An instructor wants to check student
teams without being able to change their work or their decisions. A third story asks for
one combined projects view grouped by team. Separately, the user decided that the person
who created a requirement may approve or deny it: ADR-038 made a second member review it,
which blocked teams where the author is also the one accountable for the decision.

Decision: Team memberships and invitations gain two roles, `reviewer` and `observer`,
beside `admin` and `member`; Owner stays derived from `teams.owner_user_id` (ADR-039).
Every member in any role reads the team's projects, requirements, criteria versions,
follow-ups, evidence and its history and suggestions, documents, members, and decisions.
Owners, Admins, and Members ("editors") create, edit, archive, and restore requirements,
set milestones, add and remove follow-ups, link, refresh, unlink, and move evidence, scan,
confirm, and reject suggestions, and upload and archive documents. Reviewers and Observers
get 403 "Your role on this team can read this project but not change it." on all of those.
Owners, Admins, Members, and Reviewers record decisions; Observers get 403 "Observers can
read decisions but not record them." The requirement's author may record a decision,
replacing ADR-038's author rule. The API checks the role under the same team lock as
membership (ADR-040), and writes that read GitHub first check it again under the lock.
Managing the team and its projects stays with the Owner and Admins (ADR-040, ADR-041).
The Owner invites and assigns any of the four roles; Admins invite Members, Reviewers, and
Observers but not Admins, and remove any of those three. The web hides controls a role
cannot use, and says why on the new-requirement, edit, and upload pages; the API stays
the authority. The invitation dialog describes what the chosen role can do. The combined
projects view at /projects groups projects by team (by name, then ID), shows the caller's
role per team, and links each team heading to /teams/{id}/projects. Migration
TeamReviewerObserverRoles widens `ck_team_members_role` and `ck_team_invitations_role`.

Consequences: One person can now create and accept a requirement, so "Accepted" no longer
proves that a second person looked; the decision history still says who decided and when.
A team that wants a second reviewer must agree that among themselves. A Reviewer can make
a decision outdated only indirectly, never by editing. Rolling the migration back removes
Reviewer and Observer memberships and invitations rather than turning them into Members,
which would let them edit; those people lose access until re-invited. Roles are per team,
not per project. Ownership can still be transferred to a Reviewer or Observer, who then
becomes Owner with full rights, as with any member (ADR-040). There is no audit of role
changes.

ADR-059: Requirement comments, with replies, audit events, and email notifications

Status: Accepted

Context: A user story asks that an Observer or Reviewer can raise a question on a
requirement before a meeting without changing its review status (persona: an instructor
checking student team progress before sprint review). Further specs ask for a comments
area on the requirement page, replies, author edits and deletion with permissions and
audit, comment events in the requirement's timeline, and notifications. The user chose
email notifications to the thread, deletion by the author or the Owner/Admins, and audit
events without keeping earlier text.

Decision: New tables `requirement_comments` and `requirement_comment_events` (migration
RequirementComments, RLS on, no anon/authenticated grants). Every team member in any
role, Observers included, reads and adds comments and replies; this is the one write
Observers may make, because comments are discussion, not requirement content, and they
never change the requirement, its version, its evidence, or its decisions. Bodies are
trimmed and 1 to 5,000 characters. Replies are one level deep: a reply's parent is a
top-level comment on the same requirement that is not deleted. Only the author edits a
comment. The author, the team Owner, and Admins delete it; deletion keeps the row with an
empty body, so replies stay under a "This comment was deleted." placeholder. Every
create, edit, and delete adds an event with the actor and time, and edits and deletions
discard earlier text. The list reads comments and events in one repeatable-read snapshot,
so both agree. Bodies containing a NUL character are refused with 400. Saving the same text records nothing. While the requirement or its
project is archived, the discussion is read-only (409). Writes take the team lock like
other requirement writes (ADR-040). The requirement page shows a Comments section (oldest
first, author and UTC date and time, Edited marker); the History page lists comment
events. After a comment is saved, the web server action emails the requirement's author,
everyone who has commented on it, and for a reply the parent's author, limited to current
team members and never the writer, one email each through the existing sender (ADR-016).
The email names the writer, requirement, and project and links to the comments; it does
not contain the comment text. Delivery is best effort: a failure leaves the comment saved,
shows a notice, and logs only counts or fixed messages. A 201 whose body can't be read is
still reported as posted (no notifications are sent), so nobody posts a duplicate.

Consequences: Observers are no longer strictly read-only (ADR-058 is narrowed): they can
post, edit, and delete their own comments. Deleted and edited text cannot be recovered,
so the record shows that a change happened but not what was said; moderators can remove
others' comments, and the History page names who did. There is no in-app notification
inbox, no per-user opt-out, and no mention syntax; emails depend on email delivery being
configured. A user who has authored comments or comment events cannot be hard-deleted
(foreign keys restrict), as with other recorded actions. Rolling back the migration drops
both tables and every comment.

ADR-060: Visitor IPs on web traces are sent as a keyed hash

Status: Accepted

Context: ADR-055 put the visitor's IP address on the web root span as `client.address`, so
the team could see what one source was doing when abuse is suspected. The team now plans to
let AI agents read Grafana through a read-only service account, which would hand raw IPs to
another processor and mean changing the privacy page. Jacob chose to hash the IP instead, with
a key only so that IP ranges are no longer visible, and to leave `user.id` as it is.

Decision: The web app sets `client.address` to the first 16 hex characters of
HMAC-SHA256(`TELEMETRY_IP_HASH_KEY`, the `x-real-ip` header), computed in the
`attributesFromHeaders` function passed to `@vercel/otel`
(`clientAddressFromHeaders` in `app/web/src/lib/telemetry.ts`), so the raw address never
enters a span. The key is a Sensitive Vercel variable, Production only, with a copy in the
team password manager. With no key, no IP value is recorded. The same IP gives the same value
for as long as the key is unchanged, so grouping by source and the "everything from one IP"
query still work: docs/OBSERVABILITY.md has the command that hashes an IP to search for.
A plain SHA-256 was rejected because every IPv4 address can be hashed in minutes and matched.
A second hash of the /24 prefix, to keep IP ranges, was not added.

Consequences: Grafana, exports, and agents see only hashed IPs. A hashed IP is still personal
data, so the privacy page wording stays. A value can't be turned back into an IP, only checked
against a known one. Rotating the key breaks matching across the change (at most 14 days of
traces). A leaked key lets someone confirm a guessed IP, nothing more. Rollback: revert the
code change; deleting the key alone stops IP values being recorded.

ADR-061: The API has a database readiness endpoint separate from liveness

Status: Accepted

Context: `/health` answers without touching the database (ADR-010, ADR-044), and Render
restarts the API when it fails. The service-health dashboard needs an uptime check that turns
red while the database is unreachable. Pointing Render at a database check would restart a
healthy API during every Supabase outage.

Decision: Anonymous `GET /health/ready` runs `SELECT 1` through `SpecThreadDbContext`, with a
5-second limit. It answers 200 `{ "status": "ok" }`, or 503 `{ "status": "unavailable" }` with
no detail when the query fails or no connection string is set. The API logs a warning naming
only the exception type. Render, CI's deploy check, and the `api-image` job keep using
`/health`. Neither path is traced, though both are counted in request metrics.

Consequences: Grafana's uptime check can tell a database outage from an API outage. Each call
uses one pooled connection briefly, and a full pool (5 connections) shows as unavailable. The
endpoint is public, so anyone can learn whether the database is reachable, nothing more.
Rollback: remove the endpoint and its uptime check.

ADR-062: A service-health dashboard kept as JSON in the repository, with uptime checks

Status: Accepted

Context: Production telemetry reaches Grafana Cloud (ADR-055), but nobody can see at a glance
whether the API, web app, database, or outside services are up, or which routes fail or are
slow. A dashboard edited only in Grafana has no review and no history, and agents can't read
its queries from the repository. The web app sends traces but no metrics, and on this stack
TraceQL metrics can't span more than 25 hours.

Decision: `observability/service-health.json` is the dashboard's source, with every query
explained in `observability/queries.md`. The Grafana owner imports it, and changes come back
through an export and a PR. Panels cover production over 7 days. Web panels use Grafana Cloud's
span metrics, which are on. Panels that need trace attributes Grafana's span metrics don't keep,
the web layer's HTTP status and SQL text, use TraceQL over the last 24 hours. Six Synthetic
Monitoring HTTP checks run every 5 minutes from one probe: API `/health`, API `/health/ready`
(ADR-061), web `/login`, GitHub's and Resend's status pages (failing only on a major or critical
outage), and Google's sign-in discovery document. A test checks that every query filters on
production and that each uptime check the dashboard reads is documented.

Consequences: About 52,000 check runs a month of the free 100,000. The API never sleeps, which
uses about 720 of the Render workspace's 750 free hours, and cold starts leave the data. The web
check adds 12 traced requests an hour to `GET /login`. The 24-hour panels are often empty at
current traffic. Browser health waits for Faro. A change made only in Grafana is lost at the
next import unless it is exported. Rollback: delete the dashboard and the checks.

ADR-063: Every run of a check is evidence, and only the newest run of each counts

Status: Accepted

Context: US-12 (Jira SPEC-20) asks that reviewers see the full test history on a linked
commit, "not only the latest green result": a failed run and its later re-run must both be
shown, each with its name, result, time, and log link, labeled "Check passed" or "Check
failed". ADR-035 read GitHub's check runs with the default filter, which returns only the
latest run of each check, and the combined commit status, which keeps only the latest state of
each context. A failure that was re-run green disappeared.

Decision: The API reads check runs with `filter=all` and the list of commit statuses
(`/commits/{sha}/statuses`) instead of the combined status. Each run stores its start time
(`startedAt`: a check run's `started_at`, or when a pending status was posted) alongside
`completedAt`. A status context reports every state change, so a `pending` entry is kept only
while it is that context's newest; once the context reports again, the pending entry was not a
result of its own. Runs are grouped by kind and name; all but the newest of each (by start or
report time, then GitHub's ID) are stored with `superseded: true`. Checks are sorted by name,
then kind, then oldest run first, and the first 100 are kept. The Evidence complete rule
(ADR-057) now reads only runs that are not superseded: a failure fixed by a re-run no longer
blocks it, and a pass followed by a failing re-run does. On screen, results read "Check passed"
and "Check failed" (other results keep their words); every run shows when it finished, or when
it started while running, with its log link; earlier runs are marked "Earlier run" and greyed;
the summary counts each check's newest run and adds "N earlier runs". No migration: the runs
live in the existing `checks` JSON, and rows stored before this read as one current run each.

Consequences: A commit with many re-runs reaches the 100-run limit sooner, and runs past it are
counted only in `checkCount`. Stored checks keep the old shape until the next link or refresh.
The two-request cost of reading checks (ADR-035) is unchanged. How GitHub orders and filters
real check runs and statuses follows its documentation and has not been confirmed against the
real GitHub; try it once on a repository with a re-run. Rollback: revert the change; stored
runs with `superseded` are then read as current runs again, which can mark requirements as
missing passing checks until they are refreshed.

ADR-067: The project overview counts requirements by evidence status, and shared pull requests are flagged

Status: Accepted

Context: US-18 (Jira SPEC-26) asks for a summary of evidence status across a project: counts by
status on the project page, each opening the matching requirements, and a flag on requirements
that share the same linked pull request. The requirement list already carries each
requirement's Evidence complete status and missing parts (ADR-057), but not which pull requests
other requirements also link.

Decision: The requirement list adds `sharedPullRequests`: the numbers of a requirement's linked
pull requests that another requirement of the same project links from the same repository,
archived requirements included. The project overview shows six counts of its active
requirements: Evidence complete, missing an issue, missing a merged pull request, missing passing
checks, missing a release (a requirement missing several parts is counted in each), and sharing a
pull request with another requirement. Each count links to the Requirements tab with
`?evidence=complete|issue|merged_pull_request|passing_checks|release|shared`, which filters the
list the API returned (with the milestone filter too) and says what it shows, with a "Show all"
link. Requirement rows flag shared pull requests as "Shares #9". The counts and filters are
computed in the web app from the list; only the flag needs the API. Requirement rows now wrap
their details below the title when space runs out, so titles aren't cut short.

Consequences: Sharing is not wrong in itself (one pull request can implement two requirements);
the flag asks a reviewer to check. A link moved between requirements stops being shared. The
list makes one more query per request. An API older than this sends no field, which reads as
nothing shared. Requirements without an evidence status (an older API) are in no count but the
total. Rollback: revert; no data is stored.

ADR-064: The evidence thread is assembled from recorded data, oldest first

Status: Accepted

Context: US-16 (Jira SPEC-24) asks for one chronological thread per requirement showing its
criteria, links, checks, releases, and decisions, each event with what happened, who did it, and
when, and the acceptance criteria at the top. US-20 (SPEC-28) adds that evidence added after a
decision appears after it. Everything the thread needs is already recorded: the requirement's
creation, criteria versions (ADR-051), evidence link changes (ADR-054, ADR-056), GitHub's
snapshots of linked work with their check results and release contents (ADR-033 to ADR-037),
and decisions (ADR-038). The scaffold reserved `/projects/{id}/requirements/{id}/evidence` as
"Evidence thread".

Decision: The thread is a read-only page at that route, built in the web app by `buildThread`
(app/web/src/lib/thread.ts) from the API reads the requirement page already uses; no endpoint,
table, or migration is added. The page shows the current acceptance criteria and the Evidence
complete status first, then every event oldest first: requirement created; each criteria
version; every link added, removed, confirmed, rejected, or moved, by its person; for work linked
now, an issue or pull request opened (by its GitHub author), merged, closed, or closed without
merging, a commit, every finished check run with its result and log link, and a release
published with the linked changes it includes; and every decision with its criteria version and
note. Events at the same moment keep a natural order (requirement, criteria, GitHub work, links,
checks, decisions). Times are shown in UTC to the minute. GitHub's events say "By ada on
GitHub" or "Reported by GitHub"; SpecThread's say "By" and the member's name. A check still
running has no time yet: it is counted under the thread and placed once it reports. The
requirement page links to the thread from its header.

Consequences: GitHub events reflect the links as they are now and as of the last read: work
that was unlinked keeps only its "Linked" and "Removed" events, and a merge or check that
happened after the last refresh appears after the next one. Commits inside a pull request are
not listed one by one (they remain on the requirement page). Comments and follow-ups stay on
their own sections and on the History page. The page makes seven API reads, as the History page
does. Rollback: restore the scaffold page; nothing is stored.

ADR-065: Requirement changes are recorded, and a project has an audit trail

Status: Accepted

Context: US-21 (Jira SPEC-29) asks that every important change (requirement edits, links,
releases, decisions) store who made it and when in UTC, and that users can't edit or delete
audit entries. Links (ADR-054, which covers releases, since a release is a link), decisions
(ADR-038), follow-ups (ADR-052), and comments (ADR-059) already have append-only records.
Requirements kept only their creator and their last editor (ADR-050), so every earlier edit's
author and time were lost, and archiving, restoring, and milestone changes left no trace. The
scaffold reserved `/projects/{id}/audit` as "Project audit trail".

Decision: Migration RequirementEvents adds `requirement_events`. The API adds a row in the same
transaction as each change: `created` with the requirement; `edited` on every save with the new
version and which of title, description, criteria, and documents changed (an empty list when
nothing did); `archived` and `restored` only when the state actually changes; and
`milestone_set` (with the label) or `milestone_cleared` only when the label actually changes. A
refused or failed change records nothing. Rows are never updated or deleted by the API; the
table has RLS on, no grants to Supabase's browser roles, and restrictive foreign keys, like the
other record tables. `GET /requirements/{id}/events` lists a requirement's changes, newest
first, and the History page shows them as "Requirement changes". `GET /projects/{id}/audit`
merges the newest 200 entries across requirement changes, evidence link changes, decisions,
follow-up changes, and comment activity (without comment text), newest first, and the reserved
page shows it, linked from the project overview's Activity card. Every member, Observers
included, reads both. The migration backfills only what was stored: creations, and the save of
each requirement's current version.

Consequences: Each requirement save writes one more row. The audit trail page shows at most 200
entries; a requirement's History page lists all of its own. The database owner (migrations,
the Supabase dashboard) can still change rows; the guarantee is that no user can through the
product or the Data API. A database trigger forbidding updates and deletes was not added,
because existing tests and rollbacks of earlier migrations change those older record tables
directly. Rolling the migration back deletes the requirement change record only. The evidence
thread (ADR-064) can add these events once both are merged.

ADR-066: Releases are recorded per project with the environment and date they were deployed

Status: Accepted

Context: US-13 (Jira SPEC-21) asks to record a release or deployment and see which requirements
it includes, so reviewers know a change reached staging or production: a release records its
name/tag, environment, and date; requirements whose linked commits are in it show it; and the
record shows who added it. ADR-037 lets one requirement link a release and compares it with that
requirement's changes, but it records no environment or deployment date, and each requirement has
to link the release itself. GitHub deployments can't be read: the app lacks that permission
(ADR-037). The scaffold reserved `/projects/{id}/releases` and `/releases/{releaseId}`.

Decision: Migration ProjectReleases adds `project_releases`. An Owner, Admin, or Member records a
published release of the connected repository by its tag, with an environment (free text up to
50 characters; Production, Staging, and Test are offered) and the calendar date it was deployed
(not after tomorrow in UTC). The API reads the release from GitHub as the app, then asks GitHub's
compare endpoint, once per distinct commit, whether the release's history includes each linked
commit and merged pull request (by its merge commit) in the project, archived requirements
included, and stores the answers by evidence ID. At most 300 distinct commits are compared in one
request. GitHub is read without the team lock and the save rechecks role, archive state, and the
connected repository under it (ADR-048). The same tag may be recorded once per environment. Who
recorded it and when are kept. "Compare again" re-runs the comparison so changes linked since are
included; the release itself and who recorded it don't change. Every member reads the project's
Releases tab (a new tab), each release's page with its included requirements and their changes,
and, on a requirement's page, the deployments that include it. Records can't be edited or removed
in the product.

Consequences: A recording costs one GitHub call for the release, one for its tag, and one per
distinct linked commit. Inclusion is as of the last comparison. A release linked to a requirement
(ADR-037) and a release recorded for the project are separate: the Evidence complete rule
(ADR-057) still reads only linked releases, so recording a deployment does not by itself complete
a requirement's evidence (a team decision is needed to change that). ADR-069 later makes
recorded releases count. A wrongly recorded release
can't be removed in the product yet. The evidence thread (ADR-064) and the project audit trail
(ADR-065) can add these records once merged. Rollback drops the table only.

ADR-069: A release recorded for the project also meets the release part of Evidence complete

Status: Accepted

Context: ADR-057's rule needs "a linked release that includes each merged pull request": the
release had to be linked on every requirement. ADR-066 lets a tech lead record a release once for
the project, with its environment and date, and SpecThread asks GitHub which linked changes it
contains; but such a release did not count, so a requirement could show "deployed to
Production" and "Missing release" at once, and a release covering twenty requirements needed
twenty more links. The product owner decided on 2026-11-28 that recorded releases count.

Decision: The release part is met when each merged pull request is in the history of a release
linked on the requirement (ADR-037) or of a release recorded for the requirement's project
(ADR-066), as GitHub reported when it was last compared. Any environment counts, as any linked
release does. `EvidencePolicy.Missing` is unchanged; the requirement list and every single
requirement response pass the project's recorded releases to it as release facts, because a
recorded release's comparison is keyed by evidence ID like a linked one's. The rule's text on a
requirement page reads "A linked or recorded release that includes each merged pull request".
Decisions are unaffected: recording a release doesn't change a requirement's links, so it never
makes a decision outdated.

Consequences: Recording or comparing a release again can turn many requirements Evidence complete
at once. A recorded release counts only for changes linked when it was last compared; "Compare
again" picks up later links. Each requirement read makes one more query for the project's
recorded releases. Rollback: stop passing recorded releases to the rule.

ADR-070: The predefined verification runs as one GitHub Actions workflow per project

Status: Accepted

Context: US-15 (Jira SPEC-23) asks a tech lead to run the project's predefined Playwright
verification and record its result as evidence: only the predefined path can be run, and the
result, time, and run log are kept on the linked requirement. Running browsers on SpecThread's
own API host would mean executing a team's code there. The product owner chose GitHub Actions
(2026-11-28). The scaffold reserved `/projects/{id}/settings/verification`.

Decision: Migration ProjectVerification adds `project_verifications` and `verification_runs`.
The team's Owner or an Admin names one workflow file of the connected repository and its branch;
SpecThread saves it only after GitHub, read as the app, confirms the workflow exists and is
active. An Owner, Admin, or Member starts a run from a requirement: the API records the run as
`requested` under the team lock (one unfinished run per requirement), then calls GitHub's
`workflow_dispatch` for exactly that workflow and branch, with one input, `specthread_run`,
carrying the run's ID; anything a caller sends is ignored, so nothing else can be run. The
workflow must put that input in its run name (a template is on the settings page), so "Refresh
from GitHub" finds the run among the workflow's `workflow_dispatch` runs created since it was
requested (less five minutes for clock differences, up to 500 runs, page by page) and stores its GitHub
ID, result (as for checks: passed, failed, cancelled, skipped, neutral), start and finish times,
and its page, which holds the logs. A dispatch GitHub refuses is kept as `not_started` with the
reason shown. Results read "Check passed" and "Check failed". The GitHub App needs Actions read
and write (DEPLOYMENT.md). Every member reads the settings and the runs; Reviewers and Observers
can't start or refresh them. Verification results are evidence shown on the requirement; they
are not part of the Evidence complete rule (ADR-057).

Consequences: A run is only as fresh as the last refresh; there is no webhook. A workflow
without the input in its run name can be started but never found. Re-pointing the project at
another repository makes the setting stale until it is set up again. The finish time is GitHub's
last update of the run. How the real GitHub lists `workflow_dispatch` runs and their
`display_title` follows its documentation and is not exercised by tests. Rollback drops both tables.

ADR-068: Requirements are exported as a PDF generated in the web app with pdf-lib

Status: Accepted

Context: US-22 (Jira SPEC-30) asks a client reviewer to export a set of requirements with their
decisions and evidence summary as a PDF to send to someone who won't sign in: each requirement's
title, acceptance criteria, evidence status, and latest decision with reviewer and date; limited
to one milestone or sprint when wanted; with links back to SpecThread. The product owner chose a
generated PDF download over a print-to-PDF page (2026-11-28). The scaffold reserved
`/projects/{id}/exports`.

Decision: `GET /projects/{id}/export?milestone=` returns, in one call, the project's active
requirements (or one milestone's) with their criteria, Evidence complete status (ADR-057, with
the project's recorded releases counted as ADR-069 says), and
latest decision with the reviewer's name. Any member, Observers included, reads it. The web app
adds the `pdf-lib` dependency (1.17.1, pinned; pure JavaScript, no native code, so it runs on
Vercel) and builds the PDF in `app/web/src/lib/project-export.ts`: a heading with the project,
milestone, and time; a note that Evidence complete and Accepted don't mean proven correct; then
each requirement with its title and an "Evidence and history" line linking to its SpecThread page,
its numbered criteria, evidence status, and latest decision (with "needs a new review" when it is
outdated) and note; and page numbers. Links use the configured `BETTER_AUTH_URL`, as invitation
links do, never the request's host. `GET /projects/{id}/exports/pdf?milestone=` (a route handler
behind the session proxy) sends it as an attachment, never cached, named like
`checkout-sprint-3-2026-11-28.pdf`. The Exports page offers the choice and the download; the
Requirements tab links to it with the milestone being viewed.

Consequences: The standard PDF fonts cover Western European text only; any other character
(emoji, most non-Latin scripts) prints as "?" until a Unicode font is embedded, which would add a
font file and `@pdf-lib/fontkit`. The whole PDF is built in memory, fine for hundreds of
requirements. Archived requirements are not exported. pdf-lib has had no release since 2021; it
is stable, but a replacement may be needed if it stops working with a future Node.js. Rollback:
remove the route, page, endpoint, and dependency.

ADR-071: Project settings send members and invitations to the team; no project ownership page

Status: Accepted

Context: US-46 (Jira SPEC-63). The scaffold reserved `/projects/{id}/settings/invitations` and
`/projects/{id}/settings/ownership`, both marked "if supported". Membership and invitations
belong to the team, not the project (ADR-031, ADR-040), and the product owner chose not to let a
project move between teams.

Decision: Both pages are removed from the route catalog; their addresses redirect to the
project's Settings page. Settings shows "Members and invitations, Managed on <team>" to every
member, linking to `/teams/{teamId}/members`. No API, data, or permission changes.

Consequences: Old links still land somewhere useful. Moving a project to another team stays
unsupported; it would need its own decision on access, links, and audit.

ADR-072: Sessions are listed and signed out through Better Auth, with tokens kept on the server

Status: Accepted

Context: US-41 (Jira SPEC-58) asks to see where one is signed in (browser and operating system,
when signed in and last active, which is this device, no IP address) and to sign out one other
session or all others after confirmation. Better Auth (ADR-016) already stores sessions with their
user agent and IP address and offers list and revoke endpoints. Listing requires a session signed
in within its fresh age (one day by default) because the list contains session tokens. The product
owner chose to keep that check and ask older sessions to sign in again (2026-11-29).

Decision: `/settings/sessions` lists sessions on the server with `auth.api.listSessions` and sends
the browser only each session's ID, a device name read from its user agent
(`lib/sessions.ts`, no new dependency), when it was signed in, and when it was last refreshed,
shown as "Last active" to the day (Better Auth refreshes a session at most once a day). This device
comes first, without a sign-out button; Log out ends it. A server action signs out one other session
by ID: it finds the token in the caller's own list and refuses IDs that are not there or are this
device's. "Sign out all other sessions" calls `revokeOtherSessions`, which needs no recent sign-in,
so it is offered on both views. A session signed in more than a day ago sees "Sign in again to see
your sessions"; its button signs out and opens sign-in, which returns to Sessions. Both sign-outs ask
for confirmation. IP addresses are never shown. No API, migration, or Better Auth setting changes.

Consequences: Signing a session out deletes its row, so its next page request goes to sign-in and it
can't obtain new API tokens (the browser never holds one, ADR-015). An API token already minted for
a request in flight stays valid until it expires. "Last active" is approximate to a day. Device
names come from user agents, which browsers can change or fake; unknown ones read "Unknown device".

ADR-073: Integrations is a read-only overview of GitHub connections, with Atlassian and GitLab marked not available

Status: Accepted

Context: US-42 (Jira SPEC-59). The scaffold reserved `/settings/integrations`. GitHub sign-in is
linked on Account (ADR-016), and a repository is connected per project by its team's Owner or an
Admin (ADR-032, ADR-041), so nothing about integrations lived in one place. The product owner chose
a read-only overview, with Atlassian (Jira) and GitLab shown as placeholders for later
(2026-11-29). PROJECT.md keeps other source-control providers out of the MVP.

Decision: The page shows whether the user's GitHub sign-in is linked (and says when GitHub sign-in
isn't enabled in this deployment), how many active projects are connected, and every project of
their teams, archived ones included and marked, grouped by team (by name, then ID), active projects
first, each with its repository's full name or "Not connected" and a link to its repository
settings. It changes nothing: linking stays on Account and connecting stays in project settings.
Atlassian (Jira) and GitLab each get a card labeled "Not available yet" with one sentence and no
button, link, or form. The web reads existing endpoints only: `/projects`, `/teams`, each team's
archived projects, and each project's repository. A repository that can't be read shows "Couldn't
be read" on its own row; a failed project or team list shows the error page. No API, migration, or
variable.

Consequences: The page makes one API call per team and per project, fine for a small team's
dozens of projects; a single endpoint returning every connection would be the fix if that grows.
The Atlassian and GitLab cards promise no date; adding either needs its own decision.


ADR-074: Getting started is a checklist worked out from current data, with guided project and repository steps

Status: Accepted

Context: US-44 (Jira SPEC-61). The scaffold reserved `/welcome`, `/onboarding/project`, and
`/onboarding/repository` in the Getting started group. First-team onboarding at `/onboarding` already
exists (ADR-040). The product owner chose a live checklist with guided steps over static pages
(2026-11-29).

Decision: Welcome lists four steps, each done or not done and linked to where it is done: join a
team, create a project, connect a GitHub repository, and write a first requirement. Each is worked
out on every visit from existing endpoints: `/teams`, `/projects` (whose `requirementCount` gives the
requirements), and each active project's repository. Nothing is stored, so a step can become undone
again. A repository that can't be read leaves its step "Couldn't be checked" rather than done or not.
Project setup shows the existing create-project form for the teams the user owns or administers, and
tells anyone else who can. Repository setup lists the user's active projects with their repository
or "Not connected", marks connected ones, notes where only the Owner or an Admin can connect, and
links to each project's repository settings. Styles live in a CSS module beside the Welcome page.

Consequences: Each visit makes one API call per active project for its repository, as Integrations
does (ADR-073). The checklist says nothing about archived projects. The onboarding step pages need
finished first-team setup, like other pages (ADR-040). No API, migration, or variable.

ADR-075: Preferences are saved per user through the API, dates on pages follow the chosen time zone, and sign-in opens the start page

Status: Accepted

Context: US-37 (Jira SPEC-54). The scaffold reserved `/settings` as Preferences. Every date was
shown in UTC (ADR-059, ADR-063), signing in opened the dashboard (ADR-023), and archived
requirements had their own view (ADR-050). The product owner chose (2026-11-30): the time zone
applies to SpecThread pages only, while comment emails and PDF exports stay in UTC because they
go to other people; the zone is picked from a list with a "use this device's time zone" button;
"show archived" applies to requirement lists only.

Decision: Migration UserPreferences adds `user_preferences` (one row per user, created on first
save). `GET /me/preferences` answers the caller's preferences or the defaults (UTC, Dashboard,
archived hidden); `PUT` replaces them in one upsert after validation; `GET /time-zones` lists the
IANA zones the server's own zone database knows. The form offers only those names, because
browsers name some zones by older aliases the server lacks (Asia/Calcutta for Asia/Kolkata); the
device button matches the browser's zone to the list by what the runtime resolves both to.
Dates: `formatDate` and `formatDateTime` take a zone (UTC by default), and date-times name it
("Oct 8, 2026, 10:05 AM EDT"). Server pages read the zone once per render; the project and team
layouts, and the Sessions page, give it to client components through a context. Calendar dates such as a deployment's date
are not shifted. The public invitation preview, emails, and PDFs stay in UTC. If preferences can't
be read, pages show UTC and the defaults; the Preferences page itself shows the error page, so
nobody saves over preferences they couldn't see. Start page: `/start` redirects to the chosen
page (Dashboard, Projects, or one of the user's teams' projects), and is now the default after
signing in and the target of "Back to app"; a team the user has left opens the dashboard. Archived
requirements: with the preference on, the Requirements tab lists them in an Archived section below
the active ones, with the same filters; counts stay on the active ones.

Consequences: Each page that shows dates makes one more API call for preferences, cached per
render. A failed save keeps the submitted choices, because the form is rebuilt from them after
each result (React resets forms after an action). Signing in now goes through one redirect
(`/start`). Rollback: drop the table with the rollback script; the web then shows UTC and opens the
dashboard (its reads fall back to the defaults), and `/start` still works.

ADR-NNN: Title

Status: Proposed, Accepted, Superseded, or Rejected

Context:

Decision:

Consequences:
