# ADR-094: Offer a caller-scoped personal data download

Status: Accepted

Context: SPEC-60 asks for an explanation of stored account data and a downloadable copy.
Account deletion remains unavailable under ADR-016.

Decision: Your data describes stored data and downloads a JSON document through an authenticated,
same-origin route. The API scopes each category to the JWT subject and selects only the profile
fields, provider names, memberships and roles, preferences, authored comments, and recorded
decisions needed for the download. It excludes provider identifiers and credentials, session
data, and the shared evidence snapshot attached to a decision.

Consequences: The API and download response are private and uncacheable. The document includes
the caller's own contributions, including those made before leaving a team. No database schema
change is needed for the export.
