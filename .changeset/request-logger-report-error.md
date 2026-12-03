---
'@lowdefy/api': patch
'@lowdefy/docs': patch
'@lowdefy/docs-content': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/server-e2e': patch
---

feat(api): Request resolvers get a logger and reportError

Connection plugins' request resolvers now receive `logger` and `reportError`. `logger` is the request's logger with the step's `endpointId`, `stepId` and `connectionId` bound, so a plugin can write its own `debug`, `info`, `warn` and `error` lines and they sit with the rest of the request's lines.

`reportError(error)` logs a fault the plugin has handled, with its config location, and sends it to error tracking without failing the request. A plugin that saved the user's work and then had a follow-up fail can report the real error and still return a result, or throw a `UserError` telling the person their changes were saved. Reporting an error twice, or reporting it and then throwing it, logs it once: the servers' error handlers no longer log or report an error already marked handled. An error the request's signal caused is logged as a cancellation, not a fault.
