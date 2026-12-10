---
'@lowdefy/api': patch
'@lowdefy/connection-mongodb': patch
'@lowdefy/connection-axios-http': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
---

fix: An endpoint's routine runs to the end after its request times out or its client leaves

In 8.0.0, once a request timed out, or on the Node server its client disconnected, its routine stopped at the next step and skipped its `:catch` and `:finally`. A routine's steps are separate writes with no transaction around them, so a stop could leave data half-written with no cleanup: an approval saved without its audit event and without the `:catch` that undoes it, or a lock never released. MongoDB aggregations and AxiosHttp calls, which can also write, were cancelled mid-way too.

Now a routine runs every step, `:catch` and `:finally` to the end, as it did before 8.0.0. `MongoDBAggregation`, `MongoDBFind`, `MongoDBFindOne`, `MongoDBTableQuery` and `AxiosHttp` run to their end. To stop a slow query when its request times out, set `maxTimeMS` in the request's `options` below `config.requestTimeout`. Use an `async: true` endpoint or a detached call for work that takes longer than the request timeout.

AI calls are still cancelled when their request times out or their client leaves, and a cancelled request is still logged once at debug, not as a fault.
