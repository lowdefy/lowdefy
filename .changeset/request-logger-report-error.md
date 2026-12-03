---
'@lowdefy/api': minor
'@lowdefy/docs': patch
'@lowdefy/docs-content': patch
---

Request resolvers receive `logger` and `reportError`. `logger` is the request's logger with the step's `endpointId`, `stepId` and `connectionId` bound, so a connection plugin can write its own `debug`, `info`, `warn` and `error` lines. `reportError(error)` logs a fault the plugin has handled, with its config location, and sends it to error tracking without failing the request, so a plugin can report the real error and still return a result or throw a `UserError` message for the person. Reporting an error twice, or reporting it and then throwing it, logs it once.
