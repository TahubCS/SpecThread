# ADR-099: Apply account display preferences before rendering

Status: Accepted

Context: SPEC-55 and SPEC-57 require account-level theme and accessibility preferences to apply
on first render on every signed-in device. The existing workspace and public frames used fixed
dark colors. F8 sets Light as the default.

Decision: Extend `user_preferences` with a theme, motion choice, text size, and link underline
flag. The existing Preferences write accepts the theme. A separate accessibility write updates
only the accessibility fields. The server renders the account values on the root element.
CSS resolves System against the device's color scheme and motion preference. The same motion
choice controls the landing and sign-in illustrations. The Preferences save also remembers the
theme on that browser for signed-out pages.

Consequences: Public pages without an account or theme cookie use Light. Signed-in pages make
one cached preferences read per render. The two migrations default existing rows to Light,
system motion, default text size, and standard link styling. To roll back, deploy the previous
web and API versions before rolling EF back to WebhookLookupIndexes. This removes only the four new
columns and their saved choices.
