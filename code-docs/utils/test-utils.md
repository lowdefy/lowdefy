# @lowdefy/test-utils

Runs a built Lowdefy app's authorization gate, API endpoints and page requests inside a Node test,
and holds the data session code journeys run on.

**Source:** `packages/utils/test-utils/`
**User docs:** `packages/docs/testing/endpoint-tests.md`; the access table's are
`packages/docs/testing/access-table.md`
**How to run its tests:** [testing.md](../testing.md#endpoint-test-harness)

## Purpose

An app installs it as a dev dependency and writes endpoint tests: Node tests that call the app's
built endpoints and requests as a named user, on an in-memory MongoDB, and read the database back.
It gives a test level below journeys, for logic, permissions and writes, which need no browser.
[testing.md](../testing.md#test-levels) says which level proves what.

| Export       | Holds                                                                                                   | Used by                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `.`          | `openTestApp`: endpoint test sessions, and `accessMatrix`, the access table                             | an app's tests; `accessMatrix` only `lowdefy test`'s access step |
| `./assert`   | `assertEquals`, `assertMatches` and matchers, with no imports beyond Node                               | an app's tests, under any runner                                 |
| `./dataSets` | the data store, data sessions, the `tests/data` loaders and the gate connections pass under a session   | `@lowdefy/server-dev` (journeys)                                 |
| `./headless` | `headlessCalls(session)`: a page's reads and calls on a session, as the page route and client send them | `@lowdefy/journey-headless`                                      |

## Decisions it is built on

- **In process, on a production build.** A test calls `callEndpoint`, `callRequest`,
  `runDetachedEndpoint` and `getPageConfig` from `@lowdefy/api` in its own process, with
  `mode: 'prod'`. No server starts and no port is used. The cost is a build after every config
  edit, so the edit loop stays on the dev server (`lowdefy_run_endpoint` with `user` and `data`)
  and endpoint tests run once before a change is called done. The agent rules say so
  (`packages/cli/src/commands/agentSetup/testingRules.js`).
- **Access is checked at the gate, not over HTTP.** The access table asks `authorizeOutcome`, which
  the page and endpoint routes both ask. It gives up the redirect a browser sees and which surface
  serves a page.
- **One implementation of data sessions.** Journeys and endpoint tests load data sets and gate
  connections with the code in `src/dataSets/`. The rules fail closed, and two copies would drift.
  The dev server still starts and owns the journey data store.
- **The server's own packages.** Everything that touches the build loads from
  `<serverDirectory>/node_modules`, never from this package's dependencies.

## `openTestApp`

`openTestApp({ configDirectory, serverDirectory, secrets })` (`src/openTestApp.js`):

1. `removeSecretsFromEnv` deletes `LOWDEFY_SECRET_*` and `CRON_SECRET` from `process.env`, before
   any package or plugin loads.
2. `getDirectories` resolves the config directory (default: the working directory) and the server
   directory (default: `<config>/.lowdefy/server`). The build does not record where its config
   is, and the stale check and `tests/data` both need it.
3. `checkBuildExists` refuses a build with no `appMeta.json`, or a server with no `node_modules`.
4. `importServerModule` loads `@lowdefy/helpers` from the server's install, for the serializer.
   It requires the package in `<server>/node_modules` itself, since Node's resolution would go on
   to folders above the server and to `NODE_PATH`, and load another copy.
5. `checkBuildVersion` refuses when `appMeta.lowdefyVersion` differs from this package's version.
   `local` (an app on a Lowdefy checkout) is not compared, as in the CLI.
6. `checkBuildFresh` refuses when the root `lowdefy.yaml` or a file `refMap.json` lists is newer
   than `refMap.json`. **Best effort**: it does not see a changed plugin, an environment value read
   at build (`_build.env`) or what a ref resolver reads, since the build's inputs cannot all be
   listed.
7. `@lowdefy/api` and `@lowdefy/errors` load from the server's install.

Every refusal names `lowdefy build --no-client-build` (`buildCommand.js`). The harness reads only
`build/` and the server's `node_modules`, so it takes a build of `@lowdefy/server` or
`@lowdefy/server-e2e`.

The app also carries `buildId`, `appMeta.buildId`, unique per build: `lowdefy test --build`
remembers a journey found to need a browser against it (`rememberedBrowserOnly`).

The plugin maps, built config and test secrets load at the first session (`loadSessionRuntime`),
so an app opened only for the access table does not pay for them.

## The access table

`app.accessMatrix({ data })` (`src/accessMatrix.js`) has one caller: the access step of
`lowdefy test` (`packages/cli/src/commands/test/access/`), which compares it with an app's committed
`tests/access.yaml` and writes that file with `--update-access`. The comparison, the diff lines, the
file and the first `roles` data set live in the CLI; this package exports nothing for them. The user
docs do not show the method, so apps meet only the file, never a snapshot of the table in a test.

It needs no session, database or plugin map:

- Users come from the data set with `parseDataSet` (`@lowdefy/node-utils`), plus a signed out
  caller, `none`.
- `createCallerGate` builds each caller's gate with `createInjectedApiContext` (`@lowdefy/api`),
  which sets the organization policy and the gate's enforcement facts from the built `auth.json`,
  as the dev and e2e servers do for an injected caller.
- `readAccessConfig` lists every page from `routes.json` and every endpoint from `api/*.json`.
- `getEndpointOutcome` answers `deny` for an `InternalApi` endpoint without asking the gate.
  `callEndpoint` refuses one before the gate, and most are built `auth.public: true`, so the
  gate's answer would read `allow`.
- Keys are sorted (`sortByKey`), so the table is the same on every run and `tests/access.yaml`
  changes by one line for each changed row.

An outcome is `allow`, `deny` or `enrol_required`. A data set user gets `enrol_required` only when
it carries `two_factor_enrolled: false`.

## Sessions

`app.openSession({ data })` (`src/openSession.js`) reads the data set (`readDataSet`, or
`readEmptyDataSet` without `data`), joins the run's data store (`getSessionStore`) and opens a
data session on it (`openDataSession`): one database per database target, indexes first, then
generated documents and fixtures, in one ordered `bulkWrite` per collection
(`seedDataSetCollection`).

### Reusing a closed session's databases

Creating and dropping databases is most of what a journey waits on (about 0.6 s a journey on
macOS), so a closed session keeps its databases for the next session on its data set
(`idleDatabases.js`), and that session resets them with `reloadDataSession` instead of loading a
new set. The pool is per process and thread (on `globalThis`, beside `dataSessionRegistry`), keyed
by store and by the data set's layout: its name, database targets, collections and indexes. The
documents are not in the key, since a reset writes them anew. An entry is taken out while a
session uses it, so sessions open at once on one data set have databases of their own, and the
pool holds one set per data set for the most sessions ever open on it at once.

- **What stays apart.** Each session gets a new id and cookie, so a request still carrying the
  last journey's cookie is refused, never served on the next one's data. A session whose
  background work outlived the 30 s wait drops its databases instead, since that work may still
  write to them. So does a session closed while a request resolver under it still runs
  (`session.running`, filled by `createGatedResolver`): a journey that failed or timed out can
  end before its calls answer, and a resolver that already read its connection would write into
  the next journey's data.
- **What a reset checks.** `loadDataSetCollection` returns the collection's indexes as loaded
  (`describeIndexes`), recorded on the session (`recordIndexes`). A reset lists each database's
  collections, their options and their indexes: a data set collection with no options and the
  indexes it was loaded with is emptied with `deleteMany`; any other collection (one the data set
  does not load included, as a fresh load would not have it), and any view, is dropped. Then each
  data set collection is written again, or loaded as on open when it was dropped.
- **Edits on the dev server.** A data set whose layout changed takes out and drops the idle entries
  of its old layout. An edit to its documents keeps the layout, and the reset writes the new ones.
- **When they go.** A run store client's `stop()` drops its idle databases (`dropIdleDatabases`),
  as the store stays up for the run's other test files; `closeTestApp` stops it. The dev server's
  store forgets its entries as it stops, and a store found dead forgets them too
  (`forgetIdleDatabases`). The orphan sweep, which runs on every open, leaves idle databases
  (`listIdlePrefixes`).

### A call

`session.as(user).call`, `.request` and `session.system().call` all go through `answerCall`,
which runs one `@lowdefy/api` call in a context of its own, as a server runs one request.

`createCallContext` builds that context with the fields the production server's middleware sets
(`packages/servers/server/src/middleware/apiContext.js`). What differs:

| Field          | In a test                                                                                                                                                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| caller         | Injected by `createInjectedApiContext`. No auth engine runs, so auth steps fail.                                                                                                                                                                                            |
| `connections`  | The app's real map, behind the data session's gate and sink (`createSessionConnections`).                                                                                                                                                                                   |
| `secrets`      | `test-secret-<NAME>` for every secret the build names, with `openTestApp({ secrets })` over them.                                                                                                                                                                           |
| `agents`       | Empty, so an agent call fails before it reaches a model provider.                                                                                                                                                                                                           |
| `sendDetached` | `createDetachedRecorder`: a `detached: true` `CallApi` is listed on the answer's `detached` as `{ endpointId, payload }` and its target never runs. There is no origin and `CRON_SECRET` is gone, so `handleEndpointCall` takes this seam instead of `sendDetachedRequest`. |
| `waitUntil`    | `trackSessionWork`, which `session.settled()` and `reset()` wait on.                                                                                                                                                                                                        |
| `handleError`  | `createFaultSink`: lists the fault on the answer's `faults`, with its config `source`, and `caught: true` when a `:catch` of the routine handled it without passing it on (`controlTry`'s `settleCaughtFaults` passes `{ caught }` once the `:catch` has run).              |

The answer is `{ status, success, response, error, body, faults, detached }`:

- `createResultAnswer` answers a call the route would answer 200. A routine that failed is a 200
  with `success: false`.
- `createErrorAnswer` answers a call that threw. An expected outcome takes its status from
  `expectedAnswers` in `@lowdefy/errors`, the table the servers' error handlers read. Anything
  else is a fault: 500, with the redacted error the wire carries.
- `toWirePayload` passes the payload through the serializer and JSON, as a client and route do.
- In production mode `error.message` of a fault is generic. The real message is in `faults`.

`session.system().call` passes `runDetachedEndpoint` a system principal: no user, endpoint auth
passes and `InternalApi` is callable. It waits for the routine and answers 200 with its result,
where the detached route answers 202 first.

`session.webhook(endpointId, { body, query, headers })` posts to an endpoint declared `webhook`
through `runWebhookEndpoint`, as the endpoints route does, so its `verify` gate runs. `body` is sent
as raw text: a string as written, anything else as JSON. It answers `{ status, body, contentType,
faults }`.

`session.as(user).page(path)` answers `{ status, pageId, pathParams }` from `getPageConfig` and
leaves the page config out.

### Connections

The harness adds no rule of its own to what a connection type's `meta.dataSet` declares
(`createSessionConnections.js`, over `sinkExternalConnections` and `applyDataSetRedirect`):

| Declaration | Under a session                                                                |
| ----------- | ------------------------------------------------------------------------------ |
| `redirect`  | Session database merged over the connection's properties (`MongoDBCollection`) |
| `walled`    | Runs unchanged; the walled connections it names are redirected                 |
| `external`  | Validated, recorded in `session.sunk`, answers `null`                          |
| none        | Refused, naming the connection                                                 |

The one exception is a stub. `session.stub(connectionType, requestType, fn)` answers that request
type (`createStubResolver`), and on an undeclared type it lets the type through the gate with
every other request type refusing (`createRefusingResolver`). A stub is called with the record
`sunk` holds, never the connection's properties, which hold its credentials. The real resolver's
`schema` and `meta` stay on the stub, so the request is still validated.

### Stubs and gates on the data session

Stubs, fail gates and pause gates are state on the data session (`session.stubs`,
`session.failGates`, `session.pauseGates`, beside `sunk`), and one function applies them:
`createSessionConnections` in `src/dataSets/`. Both hosts call it: `createCallContext` here and
server-dev's `createLowdefyContext`, so a stub or a gate behaves the same on the build host, the
dev server and in a browser run. `session.stub`, `session.fail` and `session.pauseBefore` only
write that state.

- **Stubs** are an ordered list. A test's stub is `{ connectionType, requestType, fn }`; a
  journey's has a literal `answer`. A stub narrows by `requestId`, `endpoint`, `pageId` and
  `match`, a partial match on the `request` field of the record `sunk` holds. The first stub
  that matches answers (`findStub`) and the request is recorded in `sunk`. A request no stub
  matches falls through to the resolver it would have had: the sink on an external or opened
  type, the real resolver on a redirect type.
- **Fail gates** (`session.fail()`, `addFailGate`) take `requestId` and optionally `endpoint`,
  `pageId`, `message`, `code`, `statusCode` and `times`. They throw, before the resolver runs, an
  error with the message, and the `code` and `statusCode` given (so a `:catch` reading
  `_error: statusCode` branches as on the service's own refusal; a gate with no message gets one
  naming them). It is the class `wrapResolverError` gives a real error with those fields: a
  `ServiceError` for a message alone, a 5xx, a 429 or a network code, a `RequestError` for any
  other status or code, so code that branches on the class (a webhook's verify step) takes the
  real error's path. It is branded forced (`createForcedFailure`, `@lowdefy/errors`' `markForcedFailure`), on
  any connection. The brand is a registered, non-enumerable symbol, so an app's own error with a
  `forced` property is never taken for one; `isForcedFailure` reads it in the error sinks and the
  wire projection, which sends `forced: true` to the client. Once by default, `times: n` the next n,
  `times: 'all'` every one. Each gate counts `fired`; `listUnfiredFailGates` lists the ones no
  request reached, `session.unfiredFailGates()` for a test, and `describeFailGate` names one.
- **Journey stubs** are checked against the app before they are set (`checkJourneyStubTargets`,
  over `checkStubTarget`, the check `session.stub` runs): an answer stub on a connection or
  request type the app does not have would never answer, so the journey is refused, naming the
  stub. Each journey answer stub counts `answered` (`createStubResolver`); `listUnansweredStubs`
  lists the ones that name their request (`requestId`, `endpoint`, `pageId` or `match`) and no
  request reached, and `describeAnswerStub` names one, so a journey fails on a stub that stood in
  for nothing. A stub keyed only by its types is a fallback and may go unused. A test's `session.stub` counts nothing and is never reported:
  it lasts across a file's tests.
- **Pause gates** (`session.pauseBefore(stepId)`, `addPauseGate`) hold request steps only.
  `createGatedResolver` wraps every request resolver: the first routine to reach a request an
  open gate matches stops with its request built and not yet sent, and the gate records
  `reached`. `@lowdefy/api` has no hook before a `CallApi` or control step. One gate holds one
  routine, so a test can run a second call through the same step. `releasePauseGates` releases
  and removes every gate. A journey's `hold` step races each later step's work against the open
  gates (`raceToPauseGate`), so a call that reaches one is parked rather than awaited;
  `listUnreachedPauseGates` lists the gates no request reached. Closing the data session releases
  its pause gates.

### Reset and close

`session.reset()` releases held routines, waits for background work, puts the databases back to
the data set (`reloadDataSession`, as described under "Reusing a closed session's databases"), and
empties `sunk` and the fail gates. Collections whose indexes are unchanged are kept, which is what
makes it several times cheaper than a new session. Stubs stay. A fail gate that
never fired fails the test that set it, as it fails a journey: `reset()` resets the session first,
then throws naming each one.

`session.webhook` answers `{ status, body, contentType, faults }`. The journey hosts' webhook
(`callWebhook`, server-dev's `createDevServerHost`) also answers `rid`, the call's request id: a
webhook routine that failed answers 500 with a fixed body and no request id, so a journey's
`expect.error` reads a forced failure's message by this one. In a browser run the dev server's
endpoints route names it in an `x-lowdefy-journey-request-id` header, only for a call on a
journey's data session.

`app.close()` ends the sessions, closes the MongoDB plugin's driver clients (`closeClients` from
`@lowdefy/connection-mongodb/clients`, loaded from the server's install) and this app's client on
the data store. The store itself stops with the run.

## Data sessions (`./dataSets`)

`src/dataSets/` holds what moved from `server-dev`: the data store (`getDataStore` for the dev
server, `getRunDataStore` for a test run), `openDataSession`, `readDataSet` and the loaders, and
the gate (`applyDataSetRedirect`, `createDataSetRefusal`, `sinkExternalConnections`,
`trackSessionWork`). The journey cookie, `readDataSession` and `resolveJourneyDataSet` stay in
`server-dev`. See "Data sets" in [journeys.md](../architecture/journeys.md) for the rules, and
[The data store of a test run](../testing.md#the-data-store-of-a-test-run) for the one `mongod`
the files of a `node --test` run share.

## Assertions (`./assert`)

`assertEquals` (equal at every depth) and `assertMatches` (actual holds everything expected names)
share `compareValues`. The matchers `any`, `anything`, `objectContaining`, `arrayContaining` and
`stringMatching` stand for the values they accept. The entry imports no package, not even
`@lowdefy/helpers`, so a test file can use it under any runner.

## Docs samples

Every code sample on the user docs page runs in `test/fixtureApps/docsSamples.test.mjs`, part of
`test:fixture`. The test reads the page, writes its `js` samples as test files into a copy of the
built `apps/journey-fixture`, and runs them with the script and the snapshot command the page
gives. So the page uses that app's ids, and its rules are in the test's first comment: a `js`
sample that calls `openTestApp` is a whole file starting with its path, any other `js` sample
joins the file before it, and a `yaml` sample names the app file it must match. Change the page
and run `pnpm --filter=@lowdefy/test-utils test:fixture docsSamples`.
