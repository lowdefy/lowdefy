---
'@lowdefy/build': minor
'@lowdefy/errors': minor
---

feat: Warn about public requests and endpoints that read `_payload` with no `payloadSchema`

The build now warns about a page request on a public page, or a public `Api` endpoint, that reads `_payload` but declares no `payloadSchema`. With no sign-in in the way, anyone can call it with any payload, so a schema is the only thing that says which values it accepts. The check also covers a request that declares no `payload`, since it can still be called with a crafted body. `InternalApi` endpoints and webhooks are not checked. It is a warning, so production builds still succeed, and the new check slug `payload-schema` silences it: `~ignoreBuildChecks: [payload-schema]` on the request or endpoint. The full build, the dev skeleton build and dev page builds give the same warnings.
