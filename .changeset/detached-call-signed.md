---
'@lowdefy/api': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/node-utils': patch
'@lowdefy/test-utils': patch
'@lowdefy/docs-content': patch
---

fix(api,servers): The detached route runs only calls the deployment signed

`POST /api/detached/<endpointId>` checked only `CRON_SECRET`, then ran the endpoint as whatever caller the body named: any user, any organization, or a system run that passes every authorization check. Anyone holding `CRON_SECRET`, a value sent whole on every hop and held by whatever fires the deployment's crons, could run any endpoint, `InternalApi` included, inside any organization.

The dispatching server now signs the call with the identity it carries, and the route runs only a call signed with the deployment's key, for that endpoint, in the last minute. Anything else is answered `401`, logged as `detached_unauthorized` with a `reason`, and never runs. `CRON_SECRET` is still required to reach the route.

The key is derived from the app's auth `secret`.

**Upgrade step for an app without auth that uses `detached: true`:** set the `LOWDEFY_DETACHED_SECRET` environment variable to a random string of 32+ characters, the same on every instance and never the value of `CRON_SECRET`. Until it is set, the app's detached steps fail with a config error. An app with auth needs nothing new. The dev server signs with a key of its own and needs neither. `LOWDEFY_DETACHED_SECRET` is redacted from logs and errors, and removed from the environment of endpoint tests.

During a rolling deploy, a detached call that crosses between an old and a new instance does not run as intended: a new instance refuses an old instance's unsigned call with `401`, and an old instance runs a new instance's signed call with no caller and an empty payload. Deploy all instances together, or expect detached runs started during the rollout to be lost or to run anonymously, as at-most-once delivery already allows.

Another app can no longer start a detached run here, even with this deployment's `CRON_SECRET`. To let another app start work as a system run, give it a webhook endpoint whose `verify` request checks a secret of its own.
