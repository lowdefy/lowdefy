---
'@lowdefy/api': minor
'@lowdefy/build': minor
---

feat: Page requests can declare a payloadSchema

A page request can now declare `payloadSchema`, a JSON schema its payload must match, as an endpoint already can. The server checks it before any operator in the request runs, so it catches what the refusal of `$` keys cannot: a value outside an `enum`, a string starting with `$` (`pattern: '^[^$]'`), a field name a sort or column picker should not reach, and extra keys (`additionalProperties: false`). A refusal names the failing keyword and is a config error located at the request, as a page `CallAPI` payload an endpoint refuses is. A schema ajv cannot compile fails the build. The schema stays on the server: the page artifact the browser receives does not carry it.
