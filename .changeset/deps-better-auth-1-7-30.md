---
'@lowdefy/api': patch
'@lowdefy/connection-mongodb': patch
'@lowdefy/plugin-better-auth': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
---

fix(deps): Update better-auth to 1.7.30

Updates `better-auth`, `@better-auth/cimd`, `@better-auth/oauth-provider` and `@better-auth/passkey`
from 1.7.20 to 1.7.30. The releases make revoking a session or deleting a user also expire that
browser's session cookies, stop session revocation from reporting success when the session
survives, reject an expired two-factor challenge before it sends a code or counts a failed attempt,
keep a resent two-factor code valid, and return a 401 with a `WWW-Authenticate` challenge instead
of a 500 for OAuth access tokens that fail their claim checks.

A sign-up whose verification email fails to send now still creates the account. The failure is
still reported, and the user can ask for a new link with `SendVerificationEmail`.
